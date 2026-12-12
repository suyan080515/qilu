package cn.suyan.inbox;

import android.app.Activity;
import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.SizeF;
import android.util.TypedValue;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

public final class TodayWidget extends AppWidgetProvider {
    static final String OPEN_TODAY = "cn.suyan.inbox.OPEN_TODAY";
    static final String EXTRA_DATE = "date";
    private static final String REFRESH = "cn.suyan.inbox.REFRESH_TODAY_WIDGET";
    private static final String PINNED = "cn.suyan.inbox.TODAY_WIDGET_PINNED";
    private static final String NAVIGATE = "cn.suyan.inbox.NAVIGATE_TODAY_WIDGET";
    private static final String REVISION = "rows_revision";
    private static final String[] DAYS = {"周一", "周二", "周三", "周四", "周五", "周六", "周日"};
    private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("M/d", Locale.ROOT);
    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("HH:mm", Locale.ROOT);

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences("today_widget", Context.MODE_PRIVATE);
    }

    static synchronized void updateTasks(Context context) {
        SharedPreferences store=prefs(context);
        store.edit().putLong(REVISION,store.getLong(REVISION,0)+1).apply();
        refresh(context);
    }

    static synchronized void updateSchedule(Context context, String snapshot) {
        if (snapshot == null || snapshot.length() > 2_000_000) return;
        try { new JSONObject(snapshot); }
        catch (JSONException failure) { return; }
        SharedPreferences store=prefs(context);
        if(snapshot.equals(store.getString("schedule","")))return;
        store.edit().putString("schedule",snapshot).putLong(REVISION,store.getLong(REVISION,0)+1).apply();
        refresh(context);
    }

    static boolean pin(Activity activity) {
        AppWidgetManager manager = AppWidgetManager.getInstance(activity);
        try {
            PendingIntent confirmed = PendingIntent.getBroadcast(activity, 602,
                new Intent(activity, TodayWidget.class).setAction(PINNED), PendingIntent.FLAG_IMMUTABLE);
            return manager.isRequestPinAppWidgetSupported()
                && manager.requestPinAppWidget(component(activity), null, confirmed);
        } catch (IllegalStateException | SecurityException failure) { return false; }
    }

    static boolean installed(Context context) {
        return AppWidgetManager.getInstance(context).getAppWidgetIds(component(context)).length > 0;
    }

    private static ComponentName component(Context context) {
        return new ComponentName(context, TodayWidget.class);
    }

    private static PendingIntent rowClick(Context context, int id, LocalDate day) {
        Intent intent = new Intent(context, MainActivity.class).setAction(OPEN_TODAY)
            .setData(widgetUri("entry", id, day.toString())).putExtra(EXTRA_DATE, day.toString())
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int flags=PendingIntent.FLAG_UPDATE_CURRENT;
        if(Build.VERSION.SDK_INT>=31)flags|=PendingIntent.FLAG_MUTABLE;
        return PendingIntent.getActivity(context, 612, intent, flags);
    }

    private static PendingIntent navigate(Context context, int id, int direction) {
        Intent intent = new Intent(context, TodayWidget.class).setAction(NAVIGATE)
            .setData(widgetUri("day", id, Integer.toString(direction)))
            .putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID,id).putExtra("direction",direction);
        return PendingIntent.getBroadcast(context, 613, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static Uri widgetUri(String kind, int id, String path) {
        return new Uri.Builder().scheme("inbox-widget").authority(kind).appendPath(Integer.toString(id)).appendPath(path).build();
    }

    private static PendingIntent refreshIntent(Context context) {
        return PendingIntent.getBroadcast(context, 601,
            new Intent(context, TodayWidget.class).setAction(REFRESH), PendingIntent.FLAG_IMMUTABLE);
    }

    static void refresh(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        update(context, manager, manager.getAppWidgetIds(component(context)));
    }

    static final class Row {
        final LocalTime time;
        final String title, clock, location;
        Row(LocalTime time, String title, String clock, String location) {
            this.time=time; this.title=title; this.clock=clock; this.location=location;
        }
    }

    static final class Day {
        final List<Row> courses = new ArrayList<>(), tasks = new ArrayList<>();
        int week;
        boolean hasStart;
    }

    static Day readDay(Context context, LocalDate day) {
        Day result = new Day();
        SharedPreferences snapshots = prefs(context);
        try {
            JSONObject schedule = new JSONObject(snapshots.getString("schedule", "{}"));
            LocalDate first = LocalDate.parse(schedule.optString("weekStart"));
            result.hasStart = true;
            result.week = WidgetCalendar.week(first, day);
            JSONArray list = schedule.optJSONArray("courses");
            for (int i=0; list!=null && i<list.length(); i++) {
                JSONObject course = list.optJSONObject(i);
                if (course == null || !WidgetCalendar.matches(result.week, day.getDayOfWeek().getValue(),
                    course.optInt("weekday"), course.optInt("fromWeek"), course.optInt("toWeek"))) continue;
                try {
                    LocalTime start = LocalTime.parse(course.optString("start"));
                    LocalTime end = LocalTime.parse(course.optString("end"));
                    String title = course.optString("name").trim();
                    String location = course.optString("location", "").trim();
                    if (title.isEmpty() || !end.isAfter(start)) continue;
                    result.courses.add(new Row(start, title, TIME.format(start)+"–"+TIME.format(end),location));
                } catch (DateTimeParseException ignored) { }
            }
        } catch (JSONException | DateTimeParseException ignored) { }
        try {
            JSONArray list = new JSONArray(AlarmScheduler.taskSnapshot(context));
            for (int i=0; i<list.length(); i++) {
                JSONObject task = list.optJSONObject(i);
                if (task == null || task.optBoolean("sample") || task.optBoolean("completed") || "study-reminder".equals(task.optString("sourceKind"))) continue;
                try {
                    LocalDateTime time = LocalDateTime.parse(task.optString("time"));
                    String title = task.optString("title").trim();
                    if (!time.toLocalDate().equals(day) || title.isEmpty()) continue;
                    String type = "截止".equals(task.optString("type"))?" 截止":"";
                    String location=task.isNull("location")?"":task.optString("location").trim();
                    result.tasks.add(new Row(time.toLocalTime(), title, TIME.format(time)+type,location));
                } catch (DateTimeParseException ignored) { }
            }
        } catch (JSONException ignored) { }
        Comparator<Row> ordering = Comparator.comparing(row -> row.time);
        result.courses.sort(ordering);
        result.tasks.sort(ordering);
        return result;
    }

    private static LocalDate selected(Context context,int id,LocalDate today) {
        SharedPreferences store=prefs(context);
        return WidgetCalendar.displayDay(today,store.getLong("anchor."+id,Long.MIN_VALUE),store.getInt("offset."+id,0));
    }

    private static synchronized void update(Context context, AppWidgetManager manager, int[] ids) {
        if (ids.length == 0) return;
        Instant now = Instant.now();
        LocalDate today = WidgetCalendar.today(now);
        long revision=prefs(context).getLong(REVISION,0);
        for (int id : ids) {
            LocalDate day = selected(context,id,today);
            Day data = readDay(context,day);
            manager.updateAppWidget(id, layouts(context, id, manager.getAppWidgetOptions(id), today, day, data.week, revision));
            manager.notifyAppWidgetViewDataChanged(id,R.id.today_list);
        }
        context.getSystemService(AlarmManager.class)
            .setAndAllowWhileIdle(AlarmManager.RTC, WidgetCalendar.nextRefresh(now).toEpochMilli(), refreshIntent(context));
    }

    private static RemoteViews layouts(Context context,int id,Bundle bounds,LocalDate today,LocalDate day,int week,long revision) {
        if(Build.VERSION.SDK_INT>=31) {
            ArrayList<SizeF> sizes=bounds.getParcelableArrayList(AppWidgetManager.OPTION_APPWIDGET_SIZES);
            if(sizes!=null&&!sizes.isEmpty()) {
                Map<SizeF,RemoteViews> bySize=new LinkedHashMap<>();
                for(SizeF size:sizes) {
                    if(size!=null&&size.getWidth()>0&&size.getHeight()>0&&bySize.size()<16) {
                        bySize.put(size,render(context,id,Math.round(size.getWidth()),Math.round(size.getHeight()),today,day,week,revision));
                    }
                }
                if(!bySize.isEmpty()) return new RemoteViews(bySize);
            }
        }
        int minWidth=bounds.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH,250);
        int maxWidth=bounds.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH,minWidth);
        int minHeight=bounds.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT,232);
        int maxHeight=bounds.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT,minHeight);
        RemoteViews portrait=render(context,id,minWidth,maxHeight,today,day,week,revision);
        if(minWidth==maxWidth&&minHeight==maxHeight)return portrait;
        return new RemoteViews(render(context,id,maxWidth,minHeight,today,day,week,revision),portrait);
    }

    private static RemoteViews render(Context context,int id,int width,int height,LocalDate today,LocalDate day,int week,long revision) {
        String pkg = context.getPackageName();
        WidgetSizing size=WidgetSizing.forBounds(width,height);
        RemoteViews view = new RemoteViews(pkg,size.compact?R.layout.today_widget_compact:R.layout.today_widget);
        int inset=Math.round(size.padding*context.getResources().getDisplayMetrics().density);
        view.setViewPadding(R.id.today_widget_root,inset,inset,inset,inset);
        view.setTextViewTextSize(R.id.today_date,TypedValue.COMPLEX_UNIT_SP,size.date);
        view.setTextViewTextSize(R.id.today_day,TypedValue.COMPLEX_UNIT_SP,size.caption);
        view.setTextViewText(R.id.today_date, DATE.format(day));
        String weekday=DAYS[day.getDayOfWeek().getValue()-1];
        view.setTextViewText(R.id.today_day,!size.compact&&week>0?weekday+" · 第 "+week+" 周":weekday);
        int offset=(int)ChronoUnit.DAYS.between(today,day);
        view.setViewVisibility(R.id.today_previous,offset>0?View.VISIBLE:View.INVISIBLE);
        view.setViewVisibility(R.id.today_next,offset<WidgetCalendar.MAX_DAYS_AHEAD?View.VISIBLE:View.INVISIBLE);
        view.setViewVisibility(R.id.today_reset,offset>0?View.VISIBLE:View.GONE);
        if(size.compact)view.setViewVisibility(R.id.today_day,offset>0?View.GONE:View.VISIBLE);
        view.setOnClickPendingIntent(R.id.today_previous,navigate(context,id,-1));
        view.setOnClickPendingIntent(R.id.today_next,navigate(context,id,1));
        view.setOnClickPendingIntent(R.id.today_reset,navigate(context,id,0));
        // Launchers cache each list adapter. Include the data revision and local day in its identity.
        Intent adapter = new Intent(context, TodayWidgetRows.class)
            .setData(widgetUri("items",id,day+"-"+today+"-"+width+"-"+height+"-"+revision)).putExtra(EXTRA_DATE,day.toString())
            .putExtra("width",width).putExtra("height",height);
        view.setRemoteAdapter(R.id.today_list,adapter);
        view.setEmptyView(R.id.today_list,R.id.today_widget_placeholder);
        view.setPendingIntentTemplate(R.id.today_list,rowClick(context,id,day));
        return view;
    }

    private static void navigateDate(Context context, Intent intent) {
        int id=intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID,AppWidgetManager.INVALID_APPWIDGET_ID);
        AppWidgetManager manager=AppWidgetManager.getInstance(context);
        boolean ownsWidget=false;
        for(int known:manager.getAppWidgetIds(component(context))) if(id==known) { ownsWidget=true;break; }
        if(!ownsWidget)return;
        LocalDate today=WidgetCalendar.today(Instant.now());
        int direction=intent.getIntExtra("direction",0);
        int previous=(int)ChronoUnit.DAYS.between(today,selected(context,id,today));
        int offset=direction==0?0:Math.max(0,Math.min(WidgetCalendar.MAX_DAYS_AHEAD,previous+Integer.signum(direction)));
        prefs(context).edit().putLong("anchor."+id,today.toEpochDay()).putInt("offset."+id,offset).apply();
        update(context,manager,new int[]{id});
    }

    @Override public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        String action=intent.getAction();
        if(NAVIGATE.equals(action)){navigateDate(context,intent);return;}
        if (REFRESH.equals(action) || PINNED.equals(action) || Intent.ACTION_BOOT_COMPLETED.equals(action) || Intent.ACTION_DATE_CHANGED.equals(action)
            || Intent.ACTION_TIME_CHANGED.equals(action) || Intent.ACTION_TIMEZONE_CHANGED.equals(action)) refresh(context);
    }

    @Override public void onUpdate(Context context, AppWidgetManager manager, int[] ids) { update(context, manager, ids); }

    @Override public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        update(context, manager, new int[]{id});
    }

    @Override public void onDisabled(Context context) {
        context.getSystemService(AlarmManager.class).cancel(refreshIntent(context));
    }

    @Override public void onDeleted(Context context,int[] ids) {
        SharedPreferences.Editor changes=prefs(context).edit();
        for(int id:ids)changes.remove("anchor."+id).remove("offset."+id);
        changes.apply();
    }
}

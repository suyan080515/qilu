package cn.suyan.inbox;

import android.content.Context;
import android.content.Intent;
import android.util.TypedValue;
import android.view.View;
import android.widget.RemoteViews;
import android.widget.RemoteViewsService;

import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

public final class TodayWidgetRows extends RemoteViewsService {
    @Override public RemoteViewsFactory onGetViewFactory(Intent intent) {
        return new Rows(getApplicationContext(), intent);
    }

    private static final class Entry {
        final String title, clock, location, section;
        final boolean heading;
        Entry(String title,String clock,String location,String section,boolean heading) {
            this.title=title;this.clock=clock;this.location=location;this.section=section;this.heading=heading;
        }
    }

    private static final class Rows implements RemoteViewsFactory {
        private final Context context;
        private final LocalDate day;
        private final WidgetSizing size;
        private volatile List<Entry> entries = Collections.emptyList();

        Rows(Context context,Intent intent) {
            this.context=context;
            LocalDate parsed;
            try {parsed=LocalDate.parse(intent.getStringExtra(TodayWidget.EXTRA_DATE));}
            catch(DateTimeParseException|NullPointerException ignored) {parsed=WidgetCalendar.today(Instant.now());}
            day=parsed;
            size=WidgetSizing.forBounds(intent.getIntExtra("width",250),intent.getIntExtra("height",232));
        }

        @Override public void onCreate() {}
        @Override public void onDestroy() {entries=Collections.emptyList();}

        @Override public void onDataSetChanged() {
            TodayWidget.Day content=TodayWidget.readDay(context,day);
            boolean today=day.equals(WidgetCalendar.today(Instant.now()));
            List<Entry> next=new ArrayList<>();
            String prefix=today?"今日":"当天";
            append(next,content.courses,prefix+"课程"," 门",content.hasStart?"没有课程":"请先设置第一周起始日期","schedule");
            append(next,content.tasks,prefix+"待办"," 项","没有待办","workspace");
            entries=next;
        }

        private static void append(List<Entry> to,List<TodayWidget.Row> rows,String title,String unit,String empty,String section) {
            to.add(new Entry(title+" · "+rows.size()+unit,"","",section,true));
            if(rows.isEmpty())to.add(new Entry(empty,"","",section,false));
            for(TodayWidget.Row row:rows)to.add(new Entry(row.title,row.clock,row.location,section,false));
        }

        @Override public int getCount() {return entries.size();}

        @Override public RemoteViews getViewAt(int position) {
            List<Entry> snapshot=entries;
            if(position<0||position>=snapshot.size())return null;
            Entry entry=snapshot.get(position);
            boolean course="schedule".equals(entry.section);
            boolean empty=!entry.heading&&entry.clock.isEmpty();
            RemoteViews view=new RemoteViews(context.getPackageName(),R.layout.today_widget_row);
            view.setTextViewText(R.id.today_row_title,entry.title);
            view.setTextViewText(R.id.today_row_time,entry.clock);
            view.setTextViewText(R.id.today_row_location,entry.location);
            view.setTextViewTextSize(R.id.today_row_title,TypedValue.COMPLEX_UNIT_SP,entry.heading?size.heading:empty?size.detail:size.courseTitle);
            view.setTextViewTextSize(R.id.today_row_time,TypedValue.COMPLEX_UNIT_SP,size.detail);
            view.setTextViewTextSize(R.id.today_row_location,TypedValue.COMPLEX_UNIT_SP,size.detail);
            int accent=course?0xff1f6e58:0xff8a5812;
            view.setTextColor(R.id.today_row_title,entry.heading?accent:empty?0xff5b6660:0xff1a211e);
            view.setImageViewResource(R.id.today_row_dot,course?R.drawable.today_widget_dot:R.drawable.today_widget_dot_task);
            view.setViewVisibility(R.id.today_row_dot,entry.heading||empty?View.GONE:View.VISIBLE);
            view.setViewVisibility(R.id.today_row_time,entry.clock.isEmpty()?View.GONE:View.VISIBLE);
            view.setViewVisibility(R.id.today_row_location,entry.location.isEmpty()?View.GONE:View.VISIBLE);
            float density=context.getResources().getDisplayMetrics().density;
            int gap=Math.round(size.rowPadding*density);
            int side=Math.round(4*density);
            view.setViewPadding(R.id.today_row,side,entry.heading?gap+side:gap,side,gap);
            view.setOnClickFillInIntent(R.id.today_row,new Intent().putExtra("section",entry.section));
            return view;
        }

        @Override public RemoteViews getLoadingView() {return null;}
        @Override public int getViewTypeCount() {return 1;}
        @Override public long getItemId(int position) {return position;}
        @Override public boolean hasStableIds() {return false;}
    }
}

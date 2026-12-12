package cn.suyan.inbox;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.LinkedHashMap;
import java.util.Map;

public final class AlarmScheduler extends BroadcastReceiver {
    static final String TIMER = "cn.suyan.inbox.ALARM";
    static final String TEST = "_sound_test_";
    private static final int IMMUTABLE = PendingIntent.FLAG_IMMUTABLE;
    private static final String PREFS = "exact_alarms";

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }
    static String taskSnapshot(Context context) { return prefs(context).getString("tasks", "[]"); }
    static boolean allowed(Context context) {
        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        return Build.VERSION.SDK_INT < 31 || alarms.canScheduleExactAlarms();
    }
    private static Intent incoming(Context context, String id) {
        return new Intent(context, AlarmScheduler.class).setAction(TIMER)
            .setData(new Uri.Builder().scheme("inbox-alarm").authority("event").appendPath(id).build());
    }
    private static void cancel(Context context, String id) {
        PendingIntent existing = PendingIntent.getBroadcast(context,0,incoming(context,id),IMMUTABLE|PendingIntent.FLAG_NO_CREATE);
        if(existing!=null) {
            context.getSystemService(AlarmManager.class).cancel(existing);
            existing.cancel();
        }
    }
    private static class Task {
        final long event;
        final String title;
        final int leadMinutes;
        Task(long event, String title, int leadMinutes) {
            this.event=event;
            this.title=title;
            this.leadMinutes=leadMinutes;
        }
        boolean sameTiming(Task other) {
            return event==other.event && leadMinutes==other.leadMinutes;
        }
    }
    private static Map<String,Task> parse(String source,long earliest) {
        Map<String,Task> result = new LinkedHashMap<>();
        try {
            JSONArray tasks = new JSONArray(source);
            for (int i=0;i<tasks.length();i++) {
                JSONObject obj=tasks.optJSONObject(i);
                if(obj==null || obj.optBoolean("sample") || !obj.optBoolean("alarmEnabled",true)) continue;
                String id=obj.optString("id"), title=obj.optString("title").trim();
                long event=ReminderRules.eventMillis(obj.optString("time"));
                if(id.isEmpty()||id.length()>100||TEST.equals(id)||title.isEmpty()||event<0) continue;
                if(id.startsWith("study-")&&"study-reminder".equals(obj.optString("sourceKind")))
                    event=ReminderRules.studyOccurrence(event,earliest,obj.optString("studyCycle","once"));
                result.put(id,new Task(event,title.length()>100?title.substring(0,100):title,leadMinutes(obj.optInt("alarmLeadMinutes",30))));
            }
        } catch(Exception ignored) { }
        return result;
    }
    private static void schedule(Context context,String id,Task task,long trigger) {
        Intent intent=incoming(context,id).putExtra("event",task.event).putExtra("lead",task.leadMinutes);
        PendingIntent ring=PendingIntent.getBroadcast(context,0,intent,IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
        PendingIntent show=PendingIntent.getActivity(context,0,new Intent(context,MainActivity.class),IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
        try { context.getSystemService(AlarmManager.class).setAlarmClock(new AlarmManager.AlarmClockInfo(trigger,show),ring); }
        catch(SecurityException ignored) { }
    }
    static synchronized void sync(Context context,String snapshot) {
        if(snapshot==null||snapshot.length()>2_000_000) return;
        try { new JSONArray(snapshot); } catch(Exception failure) { return; }
        SharedPreferences data=prefs(context);
        long now=System.currentTimeMillis();
        Map<String,Task> old=parse(data.getString("tasks","[]"),now-120000), next=parse(snapshot,now-120000);
        data.edit().putString("tasks",snapshot).commit();
        for (Map.Entry<String,Task> row:old.entrySet()) {
            Task updated=next.get(row.getKey());
            if(updated==null||!updated.sameTiming(row.getValue())) cancel(context,row.getKey());
        }
        if(!allowed(context)) return;
        for (Map.Entry<String,Task> row:next.entrySet()) {
            String id=row.getKey();
            Task task=row.getValue(), previous=old.get(id);
            boolean changed=previous==null||!previous.sameTiming(task);
            scheduleCurrent(context,data,id,task,now,changed);
        }
    }
    static synchronized void restore(Context context) {
        if(!allowed(context)) return;
        SharedPreferences data=prefs(context);
        long now=System.currentTimeMillis();
        for (Map.Entry<String,Task> row:parse(data.getString("tasks","[]"),now-120000).entrySet()) {
            String id=row.getKey();
            Task task=row.getValue();
            scheduleCurrent(context,data,id,task,now,true);
        }
    }
    private static void scheduleCurrent(Context context,SharedPreferences data,String id,Task task,long now,boolean changed) {
        boolean fired=data.getLong("fired."+id,-1)==task.event;
        if(id.startsWith("study-")&&task.event<=now) {
            Task next=parse(data.getString("tasks","[]"),Math.max(now,task.event+1)).get(id);
            if(next!=null&&next.event>task.event) schedule(context,id,next,next.event);
            return;
        }
        long when=ReminderRules.triggerAt(task.event,now,fired,changed,task.leadMinutes);
        if(when>=0) schedule(context,id,task,when);
    }

    static synchronized boolean test(Context context) {
        if(!allowed(context)) return false;
        long now=System.currentTimeMillis();
        long event=now+15000L;
        prefs(context).edit().putLong("test",event).commit();
        schedule(context,TEST,new Task(event,"夙烟闹铃测试",30),event);
        return true;
    }
    private static int leadMinutes(int value) {return value==0||value==15?value:30;}

    private static synchronized Task claim(Context context,String id,long time,int lead) {
        SharedPreferences data=prefs(context);
        if(TEST.equals(id)) {
            if(data.getLong("test",-1)!=time) return null;
            data.edit().remove("test").commit();
            return new Task(time,"夙烟闹铃测试",30);
        }
        Task task=parse(data.getString("tasks","[]"),time).get(id);
        if(task==null||task.event!=time||task.leadMinutes!=lead||data.getLong("fired."+id,-1)==time||time+(lead==0?120_000L:0L)<System.currentTimeMillis()) return null;
        data.edit().putLong("fired."+id,time).commit();
        return task;
    }
    @Override public void onReceive(Context context,Intent intent) {
        if(!TIMER.equals(intent.getAction())) { restore(context); return; }
        Uri data=intent.getData();
        String id=data!=null?data.getLastPathSegment():null;
        if(id==null) return;
        Task task=claim(context,id,intent.getLongExtra("event",-1),intent.getIntExtra("lead",30));
        if(id.startsWith("study-")) restore(context);
        if(task==null) return;
        Intent ring=new Intent(context,AlarmRing.class).putExtra("title",task.title).putExtra("event",task.event);
        try { context.startForegroundService(ring); }
        catch(IllegalStateException|SecurityException failure) { AlarmRing.postSummary(context,task.title); }
    }
}

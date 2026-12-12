package cn.suyan.inbox;

import android.app.*;
import android.content.*;
import android.media.*;
import android.net.Uri;
import android.os.*;

public final class AlarmRing extends Service {
    static final String STOP="cn.suyan.inbox.STOP_RING";
    private static final String CHANNEL="ring_now", HISTORY="ring_history";
    static final int PLAYING_NOTIFICATION=4101;
    private final Handler handler=new Handler(Looper.getMainLooper());
    private MediaPlayer player;
    private ToneGenerator fallbackTone;
    private final Runnable beep=new Runnable(){
        @Override public void run(){
            if(!ringing||fallbackTone==null)return;
            fallbackTone.startTone(ToneGenerator.TONE_PROP_BEEP2,650);
            handler.postDelayed(this,1000);
        }
    };
    private String title="事项提醒";
    private boolean started=false;
    static volatile boolean ringing;

    static void channels(Context context) {
        NotificationManager manager=context.getSystemService(NotificationManager.class);
        NotificationChannel alarm=new NotificationChannel(CHANNEL,"事项闹铃",NotificationManager.IMPORTANCE_HIGH);
        alarm.setSound(null,null);
        alarm.enableVibration(true);
        manager.createNotificationChannel(alarm);
        NotificationChannel history=new NotificationChannel(HISTORY,"响铃记录",NotificationManager.IMPORTANCE_LOW);
        history.setSound(null,null);
        manager.createNotificationChannel(history);
    }
    private PendingIntent activity(Class<?> destination) {
        Intent intent=new Intent(this,destination).putExtra("title",title).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(this,1,intent,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
    }
    @Override public int onStartCommand(Intent intent,int flags,int startId) {
        if(intent==null||STOP.equals(intent.getAction())) { finishSound(); return START_NOT_STICKY; }
        String value=intent.getStringExtra("title");
        title=value==null?"事项提醒":value;
        channels(this);
        PendingIntent stop=PendingIntent.getService(this,9,new Intent(this,AlarmRing.class).setAction(STOP),PendingIntent.FLAG_IMMUTABLE);
        Notification note=new Notification.Builder(this,CHANNEL).setSmallIcon(R.drawable.ic_inbox)
            .setContentTitle(title).setContentText("事项闹铃 · 约 30 秒后自动停止")
            .setCategory(Notification.CATEGORY_ALARM).setVisibility(Notification.VISIBILITY_PUBLIC)
            .setOngoing(true).setOnlyAlertOnce(true)
            .setContentIntent(activity(AlarmScreen.class)).setFullScreenIntent(activity(AlarmScreen.class),true)
            .addAction(new Notification.Action.Builder(null,"停止响铃",stop).build()).build();
        startForeground(PLAYING_NOTIFICATION,note);
        started=true;
        ringing=true;
        handler.removeCallbacksAndMessages(null);
        if(fallbackTone!=null) handler.post(beep);
        else if(player==null) play();
        handler.postDelayed(this::finishSound,30_000);
        return START_NOT_STICKY;
    }
    private void play() {
        Uri sound=RingtoneManager.getActualDefaultRingtoneUri(this,RingtoneManager.TYPE_ALARM);
        if(sound==null) sound=RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
        final Uri actual=sound;
        try {
            player=new MediaPlayer();
            player.setWakeMode(this,PowerManager.PARTIAL_WAKE_LOCK);
            player.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
            player.setDataSource(this,actual);
            player.setLooping(true);
            player.setOnPreparedListener(p->{if(ringing&&p==player) p.start();});
            player.setOnErrorListener((p,what,extra)->{playFallback();return true;});
            player.prepareAsync();
        } catch(Exception ignored) { playFallback(); }
    }
    private void playFallback(){
        releaseSound();
        if(!ringing)return;
        try {
            fallbackTone=new ToneGenerator(AudioManager.STREAM_ALARM,85);
            handler.post(beep);
        } catch(RuntimeException ignored) {}
    }
    private void releaseSound() {
        if(player!=null) {player.release();player=null;}
        if(fallbackTone!=null) {fallbackTone.release();fallbackTone=null;}
        handler.removeCallbacks(beep);
    }
    private void finishSound() {
        ringing=false;
        handler.removeCallbacksAndMessages(null);
        releaseSound();
        if(started) {
            stopForeground(STOP_FOREGROUND_REMOVE);
            postSummary(this,title);
            started=false;
        }
        stopSelf();
    }
    static void postSummary(Context context,String title) {
        channels(context);
        PendingIntent reopen=PendingIntent.getActivity(context,0,new Intent(context,MainActivity.class),PendingIntent.FLAG_IMMUTABLE);
        Notification note=new Notification.Builder(context,HISTORY).setSmallIcon(R.drawable.ic_inbox)
            .setContentTitle(title).setContentText("事项提醒").setAutoCancel(true).setContentIntent(reopen).build();
        try {context.getSystemService(NotificationManager.class).notify(4200+Math.floorMod(title.hashCode(),5000),note);}
        catch(SecurityException ignored) {}
    }
    @Override public void onDestroy() {
        ringing=false; handler.removeCallbacksAndMessages(null);releaseSound();super.onDestroy();
    }
    @Override public IBinder onBind(Intent i) {return null;}
}

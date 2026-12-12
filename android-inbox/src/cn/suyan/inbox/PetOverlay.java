package cn.suyan.inbox;

import android.app.*;
import android.content.*;
import android.content.res.Configuration;
import android.graphics.*;
import android.os.*;
import android.provider.Settings;
import android.view.*;
import java.io.InputStream;

public final class PetOverlay extends Service {
    private static final String STOP="cn.suyan.inbox.STOP_PET";
    private static final String CHANNEL="floating_pet";
    private static PetOverlay instance;
    private static boolean foregroundApp;
    private static boolean alarmVisible;
    private WindowManager manager;
    private WindowManager.LayoutParams params;
    private Figure figure;
    private int maxX,maxY;
    private boolean attached;

    static boolean wanted(Context c){return c.getSharedPreferences("pet",0).getBoolean("enabled",false);}
    static void wanted(Context c,boolean value){c.getSharedPreferences("pet",0).edit().putBoolean("enabled",value).apply();}
    static void activityVisible(boolean showing) {
        foregroundApp=showing;
        if(instance!=null) instance.refresh();
    }
    static void alarmVisible(boolean showing) {
        alarmVisible=showing;
        if(instance!=null) instance.refresh();
    }
    static void start(Context context) { context.startForegroundService(new Intent(context,PetOverlay.class)); }
    @Override public void onCreate(){super.onCreate();instance=this;manager=getSystemService(WindowManager.class);}
    @Override public int onStartCommand(Intent intent,int flags,int id) {
        if(intent!=null&&STOP.equals(intent.getAction())) {wanted(this,false);stopSelf();return START_NOT_STICKY;}
        if(!wanted(this)||!Settings.canDrawOverlays(this)) {stopSelf();return START_NOT_STICKY;}
        NotificationManager nm=getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel(CHANNEL,"桌面夙烟",NotificationManager.IMPORTANCE_LOW));
        PendingIntent close=PendingIntent.getService(this,0,new Intent(this,PetOverlay.class).setAction(STOP),PendingIntent.FLAG_IMMUTABLE);
        PendingIntent open=PendingIntent.getActivity(this,2,assistantIntent(),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
        Notification note=new Notification.Builder(this,CHANNEL).setSmallIcon(R.drawable.ic_inbox).setContentTitle("夙烟")
            .setContentText("桌面悬浮已开启").setContentIntent(open).setOngoing(true)
            .addAction(new Notification.Action.Builder(null,"关闭悬浮窗",close).build()).build();
        startForeground(4300,note);
        refresh();
        return START_NOT_STICKY;
    }
    private Intent assistantIntent() {
        return new Intent(this,MainActivity.class).setAction(MainActivity.OPEN_CHAT)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
    }
    private int dp(float n){return Math.round(n*getResources().getDisplayMetrics().density);}
    private void bounds() {
        android.util.DisplayMetrics frame=new android.util.DisplayMetrics();
        manager.getDefaultDisplay().getMetrics(frame);
        maxX=Math.max(0,frame.widthPixels-dp(66));
        maxY=Math.max(0,frame.heightPixels-dp(88));
    }
    private void refresh() {
        if(foregroundApp||alarmVisible||!wanted(this)||!Settings.canDrawOverlays(this)) {detach();return;}
        if(attached)return;
        bounds();
        if(figure==null) figure=new Figure();
        android.content.SharedPreferences prefs=getSharedPreferences("pet",0);
        params=new WindowManager.LayoutParams(dp(66),dp(66),WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE|WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL,PixelFormat.TRANSLUCENT);
        params.gravity=Gravity.TOP|Gravity.LEFT;
        params.x=prefs.getBoolean("dock_left",false)?dp(5):Math.max(0,maxX-dp(5));
        params.y=clamp(Math.round(prefs.getFloat("y",.72f)*maxY),0,maxY);
        try {manager.addView(figure,params);attached=true;}
        catch(SecurityException|WindowManager.BadTokenException failure) {stopSelf();}
    }
    private void detach() {
        if(!attached)return;
        attached=false;
        try{manager.removeViewImmediate(figure);}catch(IllegalArgumentException ignored){}
    }
    @Override public void onConfigurationChanged(Configuration config){super.onConfigurationChanged(config);detach();refresh();}
    @Override public void onDestroy(){detach();instance=null;stopForeground(STOP_FOREGROUND_REMOVE);super.onDestroy();}
    @Override public IBinder onBind(Intent i){return null;}
    private int clamp(int n,int min,int max){return Math.max(min,Math.min(n,max));}

    private final class Figure extends View {
        private final Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG|Paint.FILTER_BITMAP_FLAG);
        private final Bitmap atlas;
        private int downWindowX,downWindowY,row=0,frame=0;
        private float downX,downY,lastX;
        private boolean moving;
        private final int[] frameCounts={6,8,8,4};
        private final Runnable animation=new Runnable(){
            @Override public void run(){frame=(frame+1)%frameCounts[row];invalidate();postDelayed(this,row==0?145:84);}
        };
        Figure(){
            super(PetOverlay.this);
            Bitmap result=null;
            try(InputStream in=getAssets().open("app/local-assets/suyan-spritesheet.webp")){result=BitmapFactory.decodeStream(in);}
            catch(Exception ignored){}
            atlas=result;
            setContentDescription("打开夙烟");setClickable(true);
        }
        @Override protected void onAttachedToWindow(){super.onAttachedToWindow();removeCallbacks(animation);post(animation);}
        @Override protected void onDetachedFromWindow(){removeCallbacks(animation);super.onDetachedFromWindow();}
        @Override protected void onDraw(Canvas canvas){
            float center=getWidth()/2f;
            paint.setColor(Color.rgb(231,237,255));
            canvas.drawCircle(center,center,center-1,paint);
            if(atlas!=null){
                int w=atlas.getWidth()/8,h=atlas.getHeight()/9;
                canvas.drawBitmap(atlas,new Rect(frame*w,row*h,(frame+1)*w,(row+1)*h),new RectF(dp(5),dp(2),getWidth()-dp(5),getHeight()-dp(2)),paint);
            } else {
                paint.setColor(Color.rgb(35,60,155));paint.setTextSize(dp(20));paint.setTextAlign(Paint.Align.CENTER);
                canvas.drawText("夙",center,center+dp(7),paint);
            }
        }
        @Override public boolean onTouchEvent(MotionEvent event){
            if(!attached)return false;
            float x=event.getRawX(),y=event.getRawY();
            switch(event.getActionMasked()){
                case MotionEvent.ACTION_DOWN:
                    downX=x;downY=y;lastX=x;downWindowX=params.x;downWindowY=params.y;moving=false;return true;
                case MotionEvent.ACTION_MOVE:
                    if(!moving&&Math.hypot(x-downX,y-downY)<dp(6))return true;
                    moving=true;
                    int direction=x<lastX?2:x>lastX?1:row;
                    if(direction!=0&&direction!=row){row=direction;frame=0;}
                    lastX=x;
                    params.x=clamp(downWindowX+Math.round(x-downX),0,maxX);
                    params.y=clamp(downWindowY+Math.round(y-downY),0,maxY);
                    manager.updateViewLayout(this,params);return true;
                case MotionEvent.ACTION_UP:
                case MotionEvent.ACTION_CANCEL:
                    if(moving){
                        boolean left=params.x*2<maxX;
                        params.x=left?dp(5):Math.max(0,maxX-dp(5));
                        getSharedPreferences("pet",0).edit().putBoolean("dock_left",left).putFloat("y",params.y/(float)Math.max(1,maxY)).apply();
                        manager.updateViewLayout(this,params);
                    } else if(event.getActionMasked()==MotionEvent.ACTION_UP) performClick();
                    row=0;frame=0;return true;
                default:return true;
            }
        }
        @Override public boolean performClick(){
            super.performClick();row=3;frame=0;
            try{startActivity(assistantIntent());}catch(Exception ignored){}
            return true;
        }
    }
}

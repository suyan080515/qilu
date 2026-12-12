package cn.suyan.inbox;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.os.*;
import android.view.Gravity;
import android.view.ViewGroup;
import android.widget.*;

public final class AlarmScreen extends Activity {
    private final Handler handler=new Handler(Looper.getMainLooper());
    private final Runnable watch=new Runnable(){
        @Override public void run(){if(!AlarmRing.ringing) finish();else handler.postDelayed(this,500);}
    };
    @Override protected void onStart(){super.onStart();PetOverlay.alarmVisible(true);}
    @Override protected void onStop(){PetOverlay.alarmVisible(false);super.onStop();}
    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        if(Build.VERSION.SDK_INT>=27){setShowWhenLocked(true);setTurnScreenOn(true);}
        else getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED|android.view.WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        getWindow().setStatusBarColor(Color.rgb(17,29,56));
        getWindow().setNavigationBarColor(Color.rgb(17,29,56));
        LinearLayout body=new LinearLayout(this);
        body.setOrientation(LinearLayout.VERTICAL);body.setGravity(Gravity.CENTER);
        body.setPadding(35,45,35,45);body.setBackgroundColor(Color.rgb(17,29,56));
        TextView label=new TextView(this);label.setText("事项闹铃");label.setTextColor(Color.rgb(189,204,250));label.setTextSize(16);
        TextView title=new TextView(this);title.setText(getIntent().getStringExtra("title"));title.setTextSize(32);title.setGravity(Gravity.CENTER);title.setTypeface(null,Typeface.BOLD);title.setTextColor(Color.WHITE);
        Button stop=new Button(this);stop.setText("停止响铃");
        stop.setOnClickListener(v->{startService(new Intent(this,AlarmRing.class).setAction(AlarmRing.STOP));finish();});
        body.addView(label);
        LinearLayout.LayoutParams titleParams=new LinearLayout.LayoutParams(-1,-2);titleParams.setMargins(0,24,0,45);
        body.addView(title,titleParams);body.addView(stop,new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,ViewGroup.LayoutParams.WRAP_CONTENT));
        setContentView(body);
        handler.postDelayed(watch,600);
    }
    @Override protected void onDestroy(){handler.removeCallbacksAndMessages(null);super.onDestroy();}
}

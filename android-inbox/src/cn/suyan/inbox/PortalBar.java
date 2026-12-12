package cn.suyan.inbox;

import android.app.Activity;
import android.graphics.drawable.GradientDrawable;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

final class PortalBar {
    private final Activity activity;
    private final LinearLayout bar;
    final TextView status;
    final Button primary,secondary,back;
    private final TextView heading;
    static final String WEEK_BUTTON="读本周";
    static int courseInset(int widthDp){return widthDp<=360?6:10;}
    static String reviewLabel(int count){return count>0?"核对("+count+"周)":"核对";}

    void courseMode(boolean mobile,int count){
        secondary.setVisibility(mobile?View.VISIBLE:View.GONE);
        primary.setText(mobile?reviewLabel(count):"读取课表");
        back.setText(mobile?"‹":"‹ 返回");
        heading.setAutoSizeTextTypeUniformWithConfiguration(10,16,1,android.util.TypedValue.COMPLEX_UNIT_SP);
        int width=activity.getResources().getConfiguration().screenWidthDp;
        for(Button item:new Button[]{primary,secondary,back}){
            int inset=dp(mobile?courseInset(width):item==primary?12:8);
            item.setPadding(inset,0,inset,0);
            item.setTextSize(mobile?13:14);
        }
    }

    PortalBar(Activity activity, LinearLayout page, String title, String label, View.OnClickListener menu) {
        this.activity=activity;
        bar=new LinearLayout(activity);
        bar.setBackgroundColor(0xffffffff);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setPadding(dp(5),0,dp(8),0);
        page.addView(bar,-1,dp(52));
        back=button("‹ 返回",false);
        back.setContentDescription("返回");
        back.setOnClickListener(v->activity.finish());
        heading=new TextView(activity);
        heading.setText(title);
        heading.setSingleLine(true);
        heading.setEllipsize(android.text.TextUtils.TruncateAt.END);
        heading.setTextSize(16);
        heading.setTypeface(android.graphics.Typeface.DEFAULT_BOLD);
        heading.setTextColor(0xff1a211e);
        heading.setGravity(Gravity.CENTER);
        bar.addView(heading,new LinearLayout.LayoutParams(0,-2,1));
        secondary=button(WEEK_BUTTON,false);
        secondary.setVisibility(View.GONE);
        ((GradientDrawable)secondary.getBackground()).setStroke(dp(1),0xff1f6e58);
        LinearLayout.LayoutParams params=new LinearLayout.LayoutParams(-2,dp(36));
        params.rightMargin=dp(4);
        secondary.setLayoutParams(params);
        primary=button(label,true);
        if(menu!=null){
            Button more=button("⋯",false);
            more.setContentDescription("更多操作");
            more.setTextSize(21);
            more.setOnClickListener(menu);
        }
        View divider=new View(activity);
        divider.setBackgroundColor(0xffe2eae4);
        page.addView(divider,-1,dp(1));
        status=new TextView(activity);
        status.setTextSize(13);
        status.setMaxLines(4);
        status.setBackgroundColor(0xffedf4f0);
        status.setTextColor(0xff1f6e58);
        status.setPadding(dp(14),dp(7),dp(14),dp(7));
        page.addView(status,-1,-2);
    }

    private Button button(String text,boolean filled){
        Button button=new Button(activity);
        button.setText(text);
        button.setTextSize(14);
        button.setSingleLine(true);
        button.setMinWidth(0);
        button.setMinimumWidth(0);
        button.setMinHeight(0);
        button.setMinimumHeight(0);
        button.setStateListAnimator(null);
        button.setTextColor(filled?0xffffffff:0xff1f6e58);
        GradientDrawable background=new GradientDrawable();
        background.setCornerRadius(dp(20));
        background.setColor(filled?0xff1f6e58:0xffffffff);
        if(filled)background.setStroke(dp(1),0xff1f6e58);
        button.setBackgroundTintList(null);
        button.setBackground(background);
        int inset=dp(filled?12:8);
        button.setPadding(inset,0,inset,0);
        bar.addView(button,-2,dp(filled?36:44));
        return button;
    }

    private int dp(int value){return Math.round(activity.getResources().getDisplayMetrics().density*value);}
}

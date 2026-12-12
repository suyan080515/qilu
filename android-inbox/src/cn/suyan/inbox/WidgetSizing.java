package cn.suyan.inbox;

final class WidgetSizing {
    final float date, caption, heading, courseTitle, detail;
    final int padding, rowPadding;
    final boolean compact;

    private WidgetSizing(float scale,boolean compact) {
        this.compact=compact;
        date=compact?19+5*scale:22+13*scale;
        caption=compact?10+2*scale:11+2*scale;
        heading=compact?11+3*scale:12+3*scale;
        courseTitle=compact?13+5*scale:14+5*scale;
        detail=11+3*scale;
        padding=Math.round((compact?5:8)+6*scale);
        rowPadding=Math.round((compact?3:4)+3*scale);
    }

    static WidgetSizing forBounds(float width, float height) {
        float wider=limit((width-170)/155), taller=limit((height-145)/190);
        return new WidgetSizing(.8f*Math.min(wider,taller)+.2f*Math.max(wider,taller),width<164||height<140);
    }

    private static float limit(float value) { return Math.max(0,Math.min(1,value)); }
}

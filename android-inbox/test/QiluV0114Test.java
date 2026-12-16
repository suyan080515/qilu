package cn.suyan.inbox;

import java.nio.file.*;
import java.util.Arrays;

public class QiluV0114Test {
    static void check(boolean ok){if(!ok)throw new AssertionError();}
    static String read(String path)throws Exception{
        return new String(Files.readAllBytes(Paths.get(System.getProperty("qilu.project"),path)),"UTF-8");
    }
    public static void main(String[] args)throws Exception{
        check(Arrays.equals(ExpressAuthPortal.LABELS,new String[]{"淘宝待收货","拼多多待收货","京东待收货"}));
        check(Arrays.equals(ExpressAuthPortal.URLS,new String[]{
            "https://main.m.taobao.com/olist/index.html?tabCode=waitConfirm",
            "https://mobile.yangkeduo.com/orders.html?type=3",
            "https://wqs.jd.com/order/orderlist_merge.shtml?orderType=waitReceipt"}));
        String source=read("src/cn/suyan/inbox/ExpressAuthPortal.java");
        check(source.contains("strip.addView(tab,new LinearLayout.LayoutParams(0,-1,1))"));
        check(source.contains("if(orders)openTab(0)")&&!source.contains("HorizontalScrollView"));
        for(String mode:new String[]{"orders","taobao","pdd","jd"})check(ExpressAuthPortal.validMode(mode));
        for(String mode:new String[]{null,"","pdd_id","station"})check(!ExpressAuthPortal.validMode(mode));
        check(!ExpressAuthPortal.allowedOrigin("pdd_id","https","mobile.yangkeduo.com"));
        for(String host:new String[]{"u@taobao.com","jd.com:444","mobile.yangkeduo.com.invalid"})
            check(!ExpressAuthPortal.allowedOrigin("orders","https",host));
        check(ExpressAuthPortal.externalAllowed("pinduoduo",true));
        check(!ExpressAuthPortal.externalAllowed("pinduoduo",false));
        check(!ExpressAuthPortal.externalAllowed("intent",true));
        ExpressAuthPortal.OrderBatch b=ExpressAuthPortal.OrderBatch.open(null);
        check(b.add("sample")&&!b.add("sample"));
        check(ExpressAuthPortal.OrderBatch.take(b.token)!=null&&ExpressAuthPortal.OrderBatch.take(b.token)==null);
        String xml=read("AndroidManifest.xml");
        check(xml.contains("versionCode=\"37\"")&&xml.contains("versionName=\"1.0.2\""));
        System.out.println("QiluV0114Test PASS");
    }
}

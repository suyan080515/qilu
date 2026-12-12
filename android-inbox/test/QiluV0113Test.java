package cn.suyan.inbox;

import android.content.SharedPreferences;
import java.lang.reflect.Proxy;
import java.util.*;
import org.json.JSONObject;

public final class QiluV0113Test {
    static int checks;
    static void check(boolean ok){if(!ok)throw new AssertionError("check "+checks);checks++;}
    public static void main(String[] arguments)throws Exception {
        Map<String,String> values=new HashMap<>();
        SharedPreferences.Editor editor=(SharedPreferences.Editor)Proxy.newProxyInstance(
            QiluV0113Test.class.getClassLoader(),new Class<?>[]{SharedPreferences.Editor.class},(proxy,method,args)->{
                switch(method.getName()){
                    case "putString":values.put((String)args[0],(String)args[1]);return proxy;
                    case "remove":values.remove((String)args[0]);return proxy;
                    case "apply":return null;
                    default:throw new UnsupportedOperationException(method.getName());
                }
            });
        SharedPreferences prefs=(SharedPreferences)Proxy.newProxyInstance(QiluV0113Test.class.getClassLoader(),
            new Class<?>[]{SharedPreferences.class},(proxy,method,args)->{
                if("edit".equals(method.getName()))return editor;
                if("getString".equals(method.getName()))return values.getOrDefault((String)args[0],(String)args[1]);
                throw new UnsupportedOperationException(method.getName());
            });
        ExpressClient client=new ExpressClient(prefs,null);
        check(ExpressClient.loginUrl("pdd").equals("https://mobile.yangkeduo.com/login.html"));
        for(String raw:new String[]{"","pdd_user_id=demo","PDDAccessToken=","PDDAccessToken=x\ny","PDDAccessToken="+new String(new char[4097]).replace('\0','X')})
            check(!client.connect("pdd",raw));
        check(client.connect("pdd","PDDAccessToken=fixture;extra=remove"));
        check("PDDAccessToken=fixture".equals(values.get("pdd"))&&"已连接".equals(values.get("pdd_label")));
        check(client.connect("pdd","PDDAccessToken=fixture;pdd_user_id=demo"));
        check(values.get("pdd").contains("pdd_user_id=demo"));
        check(client.connect("taobao","unb=test;cookie2=fixture")&&client.connect("jd","pt_key=fixture;pin=demo"));
        JSONObject status=client.request("express_status",new JSONObject());
        check(status.getJSONObject("pdd").optBoolean("connected")&&"d***o".equals(status.getJSONObject("pdd").optString("label")));
        client.disconnect("pdd");
        check(!client.connected("pdd")&&!values.containsKey("pdd_label")&&client.connected("jd")&&client.connected("taobao"));
        for(String mode:new String[]{"orders","pdd","jd","taobao"})check(ExpressAuthPortal.validMode(mode));
        check(Arrays.equals(ExpressAuthPortal.URLS,new String[]{ExpressAuthPortal.ORDERS_URL,
            "https://mobile.yangkeduo.com/orders.html?type=3",
            "https://wqs.jd.com/order/orderlist_merge.shtml?orderType=waitReceipt"}));
        for(String h:new String[]{"yangkeduo.com","mobile.yangkeduo.com","pinduoduo.com","pinduoduo.net","wqs.jd.com","jd.hk","taobao.com","cainiao.com"}){
            check(ExpressAuthPortal.allowedOrigin("orders","https",h));
            check(!ExpressAuthPortal.allowedOrigin("orders","http",h));
            check(!ExpressAuthPortal.allowedOrigin("orders","https",h+".invalid"));
            boolean pdd=h.contains("yangkeduo")||h.contains("pinduoduo");
            check(ExpressClient.loginHost("pdd",h)==pdd&&ExpressAuthPortal.allowedOrigin("pdd","https",h)==pdd);
        }
        for(String scheme:new String[]{"pinduoduo","taobao","tbopen","openjd","openapp.jdmobile"}){
            check(ExpressAuthPortal.externalAllowed(scheme,true));
            check(!ExpressAuthPortal.externalAllowed(scheme,false));
        }
        for(String scheme:new String[]{"javascript","file","intent","content","http",null})check(!ExpressAuthPortal.externalAllowed(scheme,true));
        WebSessionCleaner.expireCookies("pdd",new WebSessionCleaner.CookieAccess(){
            public String read(String url){check(ExpressClient.loginHost("pdd",java.net.URI.create(url).getHost()));return "fixture=value";}
            public void expire(String url,String header){check(!header.contains("jd.")&&!header.contains("taobao")&&!header.contains("hunnu"));}
        });
        String xml=new String(java.nio.file.Files.readAllBytes(java.nio.file.Paths.get(System.getProperty("qilu.project"),"AndroidManifest.xml")),"UTF-8");
        check(xml.contains("versionCode=\"35\"")&&xml.contains("versionName=\"1.0.0\""));
        ExpressAuthPortal.OrderBatch batch=ExpressAuthPortal.OrderBatch.open(null);
        check(!batch.add("  ")&&batch.add("first")&&!batch.add(" first "));
        check(ExpressAuthPortal.OrderBatch.open(batch.token)==batch);
        check(batch.add(new String(new char[33000]).replace((char)0,'X')));
        for(int i=2;i<20;i++)check(batch.add("page"+i));
        check(batch.size()==20&&!batch.add("overflow"));
        check(ExpressAuthPortal.OrderBatch.take("invalid")==null);
        org.json.JSONArray pages=new org.json.JSONArray(ExpressAuthPortal.OrderBatch.take(batch.token));
        check(pages.length()==20&&pages.getString(0).equals("first")&&pages.getString(1).length()==32000);
        check(ExpressAuthPortal.OrderBatch.take(batch.token)==null);
        System.out.println("QiluV0113Test: "+checks+" checks passed");
    }
}

package cn.suyan.inbox;

import android.content.SharedPreferences;
import java.lang.reflect.Proxy;
import java.net.URL;
import java.net.URLDecoder;
import java.nio.file.Paths;
import java.util.Collections;
import javax.xml.parsers.DocumentBuilderFactory;
import org.json.JSONArray;
import org.json.JSONObject;
import org.w3c.dom.Element;

public final class QiluV0111Test {
    private static int checks;
    static void check(boolean ok){
        if(!ok)throw new AssertionError("check "+(checks+1));
        checks++;
    }
    static JSONObject sync(JSONObject... responses)throws Exception{
        SharedPreferences prefs=(SharedPreferences)Proxy.newProxyInstance(QiluV0111Test.class.getClassLoader(),
            new Class<?>[]{SharedPreferences.class},(proxy,method,args)->"cookie2=fixture");
        int[] calls={0};
        ExpressClient client=new ExpressClient(prefs,(url,cookie,body,headers)->{
            int index=calls[0]++;
            check(index<responses.length);
            JSONObject data=new JSONObject(URLDecoder.decode(url.split("&data=")[1],"UTF-8"));
            check(data.getInt("pageNo")==1&&data.getInt("pageSize")==50);
            check(index==1?!data.has("stationType"):"XY".equals(data.getString("stationType")));
            return new ExpressClient.Response(responses[index],Collections.emptyMap());
        });
        JSONObject response=client.request("express_sync_all",new JSONObject());
        check(calls[0]==responses.length);
        return response;
    }
    static JSONObject result(String ret)throws Exception{
        return new JSONObject().put("ret",new JSONArray().put(ret));
    }
    public static void main(String[] args)throws Exception{
        JSONObject empty=result("SUCCESS").put("data",new JSONObject().put("stationPackageAssembleList",new JSONArray()));
        JSONObject row=new JSONObject().put("pickupCode","B-20408").put("waybillNo","TEST00001").put("stationName","示例西门店");
        JSONObject all=result("SUCCESS").put("data",new JSONObject().put("waybillList",new JSONArray().put(row)));
        JSONObject group=new JSONObject().put("stationName","示例西门店").put("address","示例学院东区")
            .put("packageList",new JSONArray().put(row).put(new JSONObject().put("waybillNo","TEST81920"))
                .put(new JSONObject().put("pickupCode","B-20408")));
        JSONObject campus=result("SUCCESS").put("data",new JSONObject().put("stationList",new JSONArray().put(group)));
        JSONArray items=sync(empty,campus).getJSONArray("items");
        check(items.length()==2);
        check("81920".equals(items.getJSONObject(1).getString("code")));
        check("示例学院东区".equals(items.getJSONObject(1).getString("address")));
        JSONArray merged=sync(all,campus).getJSONArray("items");
        check(merged.length()==2);
        check("示例学院东区".equals(merged.getJSONObject(0).getString("address")));
        JSONObject fallback=result("SUCCESS").put("data",new JSONObject().put("packageList",
            new JSONArray().put(new JSONObject().put("waybillNo","TEST00001"))));
        JSONArray upgraded=sync(fallback,all).getJSONArray("items");
        check(upgraded.length()==1&&"B-20408".equals(upgraded.getJSONObject(0).getString("code")));
        check(sync(result("FAIL stationType"),result("FAIL stationType")).getJSONObject("results").getJSONObject("taobao").has("error"));
        check(sync(result("FAIL stationType"),campus).getJSONArray("items").length()==2);
        check(sync(result("FAIL stationType"),result("USER_VALIDATE")).toString().contains("安全校验"));
        check(sync(result("SESSION_EXPIRED")).toString().contains("登录已过期"));
        check(sync(result("waybill-5026")).toString().contains("尚未在手淘激活"));
        for(String address:ExpressAuthPortal.URLS){
            URL url=new URL(address);
            check("https".equals(url.getProtocol())&&ExpressClient.ordersHost(url.getHost()));
            check(!ExpressClient.ordersHost(url.getHost()+".invalid"));
        }
        check(ExpressAuthPortal.ORDERS_URL.endsWith("/olist/index.html?tabCode=waitConfirm"));
        Element manifest=DocumentBuilderFactory.newInstance().newDocumentBuilder()
            .parse(Paths.get(System.getProperty("qilu.project","android-inbox"),"AndroidManifest.xml").toFile()).getDocumentElement();
        check(MainActivity.class.getPackage().getName().equals(manifest.getAttribute("package")));
        check("37".equals(manifest.getAttribute("android:versionCode")));
        check("1.0.2".equals(manifest.getAttribute("android:versionName")));
        System.out.println("QiluV0111Test: "+checks+" checks passed");
    }
}

package cn.suyan.inbox;

import java.net.URL;
import java.nio.file.Paths;
import javax.xml.parsers.DocumentBuilderFactory;
import org.json.JSONArray;
import org.json.JSONObject;
import org.w3c.dom.Element;

public final class QiluV0112Test {
    private static int checks;
    static void check(boolean ok){
        if(!ok)throw new AssertionError("check "+(checks+1));
        checks++;
    }
    static JSONObject result(String ret)throws Exception{
        return new JSONObject().put("ret",new JSONArray().put(ret));
    }
    public static void main(String[] args)throws Exception{
        JSONObject dto=new JSONObject().put("stationName","示例西门菜鸟驿站").put("stationAddress","示例西门");
        JSONObject row=new JSONObject().put("waybillNo","TEST81920").put("pickupCode","***").put("status","3")
            .put("stationName","示例旧站").put("stationAddress","示例旧地址").put("signTime","null");
        JSONArray rows=new JSONArray().put(row);
        rows.put(new JSONObject().put("pickupCode","*****"));
        for(String key:new String[]{"status","signTime","pickedWaybill"}){
            rows.put(new JSONObject(row.toString()).put(key,key.equals("status")?"4":key.equals("signTime")?"1":"true")
                .put("waybillNo","REJECT"+key).put("pickupCode","A-1234"));
        }
        JSONObject second=new JSONObject().put("pickupCode","205-3-4102").put("status","null");
        JSONArray children=new JSONArray().put(new JSONObject().put("certainPickupWaybillList",rows))
            .put(new JSONObject().put("packageList",new JSONArray().put(second)));
        JSONObject west=new JSONObject().put("groupList",children).put("stationMessageDTO",dto)
            .put("packageList",new JSONArray().put(new JSONObject().put("pickupCode","C-3456")));
        JSONObject east=new JSONObject().put("stationName","示例东门").put("groupList",new JSONArray()
            .put(new JSONObject().put("waybillList",new JSONArray().put(second))));
        JSONObject nested=result("SUCCESS").put("data",new JSONObject().put("data",new JSONObject()
            .put("stationPackageAssembleList",new JSONArray().put(west).put(east))));
        JSONArray parsed=ExpressClient.packages(nested);
        check(parsed.length()==3);
        JSONObject first=parsed.getJSONObject(0);
        check("示例西门菜鸟驿站".equals(first.getString("station"))&&"示例西门".equals(first.getString("address")));
        check("81920".equals(first.getString("code"))&&"waybill5".equals(first.getString("codeType")));
        check("示例东门".equals(parsed.getJSONObject(2).getString("station")));
        JSONObject flat=result("SUCCESS").put("data",new JSONObject().put("stationList",new JSONArray()
            .put(new JSONObject().put("groupList",new JSONArray()).put("stationMessageDTO",dto)
                .put("packageList",new JSONArray().put(new JSONObject(row.toString()).put("pickupCode","B-20408")).put(second)))));
        JSONObject campus=new JSONObject(nested.toString());
        campus.getJSONObject("data").getJSONObject("data").getJSONArray("stationPackageAssembleList")
            .getJSONObject(0).put("stationMessageDTO",new JSONObject().put("stationName","示例西门菜鸟驿站"));
        JSONArray merged=QiluV0111Test.sync(campus,flat).getJSONArray("items");
        check(merged.length()==3);
        check("B-20408".equals(merged.getJSONObject(0).getString("code")));
        check("示例西门".equals(merged.getJSONObject(1).getString("address")));
        for(String error:new String[]{"USER_VALIDATE","SESSION_EXPIRED","waybill-5026"})
            check(QiluV0111Test.sync(result(error)).getJSONObject("results").getJSONObject("taobao").has("error"));
        check(ExpressAuthPortal.ORDERS_URL.equals("https://main.m.taobao.com/olist/index.html?tabCode=waitConfirm"));
        for(String host:new String[]{"m.pinduoduo.net","mobile.yangkeduo.com","pinduoduo.com"}){
            check(ExpressClient.ordersHost(host)&&ExpressAuthPortal.allowedOrigin("orders","https",host+":443"));
            for(String mode:new String[]{"taobao","jd"})check(!ExpressAuthPortal.allowedOrigin(mode,"https",host));
        }
        for(String host:new String[]{"evilpinduoduo.net","evilpinduoduo.com","m.pinduoduo.com.invalid","m.pinduoduo.net:80",
                "user@m.pinduoduo.net","jd.com.invalid","m.pinduoduo.net:bad"})
            check(!ExpressAuthPortal.allowedOrigin("orders","https",host));
        check(!ExpressAuthPortal.allowedOrigin("orders","http","m.pinduoduo.net"));
        for(String address:ExpressAuthPortal.URLS){
            URL url=new URL(address);
            check("https".equals(url.getProtocol())&&ExpressClient.ordersHost(url.getHost()));
            check(!ExpressClient.ordersHost(url.getHost()+".invalid"));
        }
        check(ExpressAuthPortal.ORDERS_URL.endsWith("/olist/index.html?tabCode=waitConfirm"));
        Element manifest=DocumentBuilderFactory.newInstance().newDocumentBuilder()
            .parse(Paths.get(System.getProperty("qilu.project","android-inbox"),"AndroidManifest.xml").toFile()).getDocumentElement();
        check(MainActivity.class.getPackage().getName().equals(manifest.getAttribute("package")));
        check("36".equals(manifest.getAttribute("android:versionCode")));
        check("1.0.1".equals(manifest.getAttribute("android:versionName")));
        System.out.println("QiluV0112Test: "+checks+" checks passed");
    }
}

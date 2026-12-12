package cn.suyan.inbox;

import org.json.JSONArray;
import org.json.JSONObject;
import java.util.Objects;

public final class ExpressClientTest {
    private static void equal(Object expected,Object actual) {
        if(!Objects.equals(expected,actual))throw new AssertionError("Unexpected fixture result.");
    }

    public static void main(String[] args) throws Exception {
        equal("e2fcca2dd3cb4908785dc10a574bc865",ExpressClient.sign("fixture",1700000000000L,"{}"));
        equal(true,ExpressClient.loginHost("taobao","h5api.m.taobao.com"));
        equal(false,ExpressClient.loginHost("taobao","taobao.com.invalid"));
        equal(false,ExpressClient.cookies("note=bad\r\nInjected: x").containsKey("note"));
        equal("jd_fixture",ExpressClient.jdSession(ExpressClient.cookies("pt_key=k; pt_pin=jd_fixture")).get("pin"));
        equal("primary",ExpressClient.jdSession(ExpressClient.cookies("pt_key=k; pin=primary; pt_pin=secondary")).get("pin"));
        equal("中文昵称",ExpressClient.jdDisplayName("%E4%B8%AD%E6%96%87%E6%98%B5%E7%A7%B0"));
        equal(true,ExpressClient.jdSession(ExpressClient.cookies("pt_pin=jd_fixture")).isEmpty());
        JSONObject pending=new JSONObject().put("status",3).put("waybillNo","W1").put("pickupCode","1-2-3456");
        JSONArray packages=new JSONArray().put(pending).put(pending)
            .put(new JSONObject(pending.toString()).put("waybillNo","W2").put("signTime","2026-12-10"))
            .put(new JSONObject(pending.toString()).put("waybillNo","W3").put("pickedWaybill",true))
            .put(new JSONObject(pending.toString()).put("waybillNo","W4").put("pickupCode","1-2-3457").put("status",2));
        JSONObject group=new JSONObject().put("stationMessageDTO",new JSONObject().put("stationName","校内驿站"))
            .put("certainPickupWaybillList",packages);
        JSONObject root=new JSONObject().put("data",new JSONObject().put("stationPackageAssembleList",new JSONArray().put(group)));
        JSONArray parsed=ExpressClient.packages(root);
        equal(1,parsed.length());
        equal("校内驿站",parsed.getJSONObject(0).getString("station"));
        equal("1-2-3456",parsed.getJSONObject(0).getString("code"));
        JSONObject jd=ExpressClient.identity(new JSONArray().put(new JSONObject().put("data",new JSONObject()
            .put("identityCode","JDMfixture"))),"JDM",1200);
        equal(1200,jd.getInt("seconds"));
        equal("JDMfixture",jd.getString("code"));
        equal(180,ExpressClient.identity(new JSONObject().put("identityCode","XNSTfixture"),"XNST",180).getInt("seconds"));
        group.getJSONObject("stationMessageDTO").put("stationAddress","样例地址");
        root.getJSONObject("data").getJSONArray("stationPackageAssembleList").put(new JSONObject()
            .put("certainPickupWaybillList",new JSONArray().put(new JSONObject().put("waybillNo","TEST81920").put("status","3"))));
        parsed=ExpressClient.packages(root);
        equal(2,parsed.length());
        equal("样例地址",parsed.getJSONObject(0).getString("address"));
        equal("waybill5",parsed.getJSONObject(1).getString("codeType"));
        equal("81920",parsed.getJSONObject(1).getString("code"));
        equal(true,ExpressClient.taobaoError("USER_VALIDATE").contains("安全校验"));
        equal(true,ExpressAuthPortal.validMode("orders"));
        equal(false,ExpressAuthPortal.validMode("other"));
        equal("com.shizhuang.duapp",MainActivity.pickupPackage("dewu_pending"));
        System.out.println("ExpressClientTest PASS (22 checks)");
    }
}

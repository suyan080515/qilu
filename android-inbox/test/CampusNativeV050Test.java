package cn.suyan.inbox;

import java.util.Objects;
import org.json.JSONArray;
import org.json.JSONObject;

public final class CampusNativeV050Test {
    private static void equal(Object expected,Object actual) {
        if(!Objects.equals(expected,actual))throw new AssertionError("expected="+expected+", actual="+actual);
    }
    public static void main(String[] args) throws Exception {
        equal(true,HunnuClient.sportsRoom("桃花坪篮球场","普通"));
        equal(true,HunnuClient.sportsRoom("101","校区体育馆"));
        equal(false,HunnuClient.sportsRoom("至善楼103教室","多媒体"));

        JSONObject base=new JSONObject().put("deviceId","a103").put("deviceNo","103").put("deviceTypeName","波轮机").put("storeName","桃花坪1栋");
        JSONArray history=UJingClient.historyMachines(new JSONObject().put("orders",new JSONArray().put(base).put(base)));
        equal(1,history.length());
        equal("a103",history.getJSONObject(0).getString("deviceId"));
        equal("103号波轮机",history.getJSONObject(0).getString("deviceName"));
        equal("桃花坪1栋",history.getJSONObject(0).getString("storeName"));
        equal(0,UJingClient.historyMachines(new JSONObject().put("orders",new JSONArray())).length());
        JSONObject scan=UJingClient.machine(new JSONObject().put("result",new JSONObject(base.toString())
            .put("createOrderEnabled",false).put("reason","运行中")));
        equal(false,scan.getBoolean("createOrderEnabled"));
        equal("运行中",scan.getString("reason"));
        equal(false,UJingClient.machine(new JSONObject().put("deviceWashModel",new JSONArray())).has("createOrderEnabled"));
        equal(3,UJingClient.runningMachine(new JSONObject(base.toString()).put("orderId",1245).put("remainTime",125)).getInt("minutes"));
        equal(0,UJingClient.runningMachine(new JSONObject().put("orderId",0)).length());
        equal(true,UJingClient.validWasherQr("http://q.ujing.com.cn/6d/index.html?cd=ABC"));
        equal(false,UJingClient.validWasherQr("https://q.ujing.com.cn@invalid.test/"));

        JSONObject reading=AcademicPortal.electricityReading("总用量 36.81\n日期 20261210 | 用量 3.16\n当前余额 ¥14.60 元");
        equal(36.81,reading.getDouble("totalUsage"));
        equal(14.60,reading.getDouble("amount"));
        equal("2026-12-10",reading.getJSONArray("dailyUsage").getJSONObject(0).getString("date"));
        System.out.println("CampusNativeV050Test PASS (18 checks)");
    }
}

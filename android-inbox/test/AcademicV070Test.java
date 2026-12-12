package cn.suyan.inbox;

import org.json.JSONArray;
import org.json.JSONObject;

public final class AcademicV070Test {
    public static void main(String[] args) throws Exception {
        JSONArray course = new JSONArray().put("人工智能技术专题与实践").put("周一").put("14:30-16:05")
            .put("1-8,10-16").put("桃花坪四教(实训楼)402教室");
        JSONArray tables = new JSONArray().put(new JSONArray()
            .put(new JSONArray().put("课程名称").put("星期").put("时间段").put("周次").put("教室")).put(course));
        JSONObject fixture = new JSONObject().put("source","official").put("weekStart","2026-09-07").put("tables",tables);
        JSONObject decoded = AcademicPortal.decodeCapture(JSONObject.quote(fixture.toString()));
        if(decoded==null||!AcademicPortal.hasAcademicEntries(decoded.optJSONArray("tables"))||
            !"2026-09-07".equals(decoded.optString("weekStart"))||
            !course.toString().equals(decoded.optJSONArray("tables").optJSONArray(0).optJSONArray(1).toString()))
            throw new AssertionError("Native capture must preserve official course fields and term start.");
        if(AcademicPortal.nextElectricityDelay(1200,true,"balance",false)!=220||
            AcademicPortal.nextElectricityDelay(1200,false,"scroll",false)!=220||
            AcademicPortal.nextElectricityDelay(1150,false,"balance",false)!=1200)
            throw new AssertionError("Electricity capture timing lost its quick path or idle backoff.");
        System.out.println("AcademicV070Test PASS (4 checks)");
    }
}

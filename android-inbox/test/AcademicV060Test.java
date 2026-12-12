package cn.suyan.inbox;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.TreeMap;
import org.json.JSONArray;
import org.json.JSONObject;

public final class AcademicV060Test {
    public static void main(String[] args) throws Exception {
        JSONArray courses=new JSONArray().put(new JSONArray().put("课程名称").put("星期"))
            .put(new JSONArray().put("离散数学").put("周一").put("08:00-09:40").put("14"))
            .put(new JSONArray().put("线性代数").put("周一").put("08:00-09:40").put("14"));
        if(!AcademicPortal.hasAcademicEntries(new JSONArray().put(courses)))throw new AssertionError("Captured courses rejected.");
        if(AcademicPortal.hasAcademicEntries(new JSONArray().put(new JSONArray().put(new JSONArray().put("课程名称")))))
            throw new AssertionError("Header-only table accepted.");
        TreeMap<String,Double> merged=new TreeMap<>();
        LocalDate today=LocalDate.now(ZoneId.of("Asia/Shanghai"));
        for(int i=0;i<30;i++){
            String day=today.minusDays(i).toString();
            JSONArray segment=new JSONArray().put(new JSONObject().put("date",day).put("amount",i+0.25))
                .put(new JSONObject().put("date",today.minusDays(30).toString()).put("amount",1));
            AcademicPortal.mergeElectricityUsage(merged,segment,30);
            AcademicPortal.mergeElectricityUsage(merged,segment,30);
        }
        if(merged.size()!=30||!merged.lastKey().equals(today.toString())||merged.get(today.toString())!=0.25)
            throw new AssertionError("Thirty unique daily electricity values must be in date order.");
        JSONObject source=new JSONObject().put("deviceId","a").put("deviceNo","104").put("storeId","floor");
        JSONArray machines=UJingClient.historyMachines(new JSONObject().put("records",new JSONArray().put(source)));
        if(!"floor".equals(machines.getJSONObject(0).getString("storeId")))throw new AssertionError("Store ID lost.");
        System.out.println("AcademicV060Test PASS (4 checks)");
    }
}

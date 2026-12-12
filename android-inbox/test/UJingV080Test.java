package cn.suyan.inbox;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

public final class UJingV080Test {
    private static JSONObject tag(String name,String id,int total,int idle) throws Exception {
        return new JSONObject().put("deviceTypeName",name).put("deviceTypeId",id)
            .put("totalNum",total).put("idleNum",idle);
    }

    public static void main(String[] args) throws Exception {
        JSONObject info=new JSONObject().put("deviceTags",new JSONArray()
            .put(tag("波轮洗衣机","t1",4,2)).put(tag("滚筒洗衣机","t2",2,1))
            .put(tag("混合洗衣机","t3",2,0)).put(tag("独立洗衣机","t4",1,0))
            .put(tag("烘干机","dry1",9,8)).put(tag("干衣机","dry2",3,2)));
        List<String> requests=new ArrayList<>();
        JSONObject result=UJingClient.storeSummary(info,type->{
            requests.add(type);
            if("t1".equals(type))throw new java.io.IOException("reserve failed");
            if("t2".equals(type))return new JSONObject();
            if("t3".equals(type))return new JSONObject().put("waitTime",13);
            JSONObject device=new JSONObject().put("waitTime",8).put("free",40).put("total",40);
            return new JSONObject().put("devices",new JSONArray().put(new JSONObject().put("device",device)));
        });
        if(!requests.equals(Arrays.asList("t1","t2","t3","t4")))throw new AssertionError("Only washer type IDs should be queried");
        if(result.getInt("free")!=3||result.getInt("total")!=9)throw new AssertionError("Counts must come from store/info");
        if(result.getInt("wait")!=8)throw new AssertionError("Shortest available wait should win");
        JSONObject fallback=UJingClient.storeSummary(info,type->{throw new java.io.IOException("unavailable");});
        if(fallback.getInt("free")!=3||fallback.getInt("total")!=9||fallback.getInt("wait")!=0)
            throw new AssertionError("All reserve requests can fail without losing live counts");
        System.out.println("UJingV080Test PASS (4 checks)");
    }
}

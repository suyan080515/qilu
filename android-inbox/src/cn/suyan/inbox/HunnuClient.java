package cn.suyan.inbox;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.Map;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONArray;
import org.json.JSONObject;

final class HunnuClient {
    private static final String BASE="https://jwglnew.hunnu.edu.cn/app-ws/ws/app-service/hunnu/room/borrow/";
    private static final long ROOM_TTL=180000L;
    private static final long CAMPUS_TTL=900000L;
    private static final int LIMIT=2*1024*1024;
    private final Map<String,Snapshot> cache=new LinkedHashMap<String,Snapshot>(32,.75f,true) {
        @Override protected boolean removeEldestEntry(Map.Entry<String,Snapshot> eldest) {return size()>48;}
    };

    private static final class Snapshot {
        final JSONArray data;
        final long time=System.currentTimeMillis();
        Snapshot(JSONArray data) {this.data=data;}
    }

    static boolean sportsRoom(String name,String type) {
        return type.matches(".*(?:体育馆|体育场|运动场|泳池).*")
            || name.matches(".*(?:体育场|体育馆|篮球场|篮球馆|乒乓球馆|健美操馆|健身馆|武术馆|网球场|羽毛球|田径场|操场|游泳|泳池).*");
    }

    static boolean handles(String route) {
        return "hunnu_campuses".equals(route)||"hunnu_rooms".equals(route);
    }

    synchronized JSONObject request(String route,JSONObject input) throws Exception {
        boolean campuses="hunnu_campuses".equals(route);
        if(!handles(route)) throw new IllegalArgumentException();
        String path="campus/building/search", body="{}", key="campuses", type="application/json";
        if(!campuses) {
            String id=input.optString("buildingId");
            String date=LocalDate.parse(input.getString("date")).toString();
            if(!id.matches("[A-Za-z0-9_-]{1,32}")) throw new IllegalArgumentException();
            key=id+"/"+date+"/"+input.optBoolean("includeSports");
            path="occupancy/search";
            type="application/x-www-form-urlencoded";
            body="start_date="+date+"&end_date="+date+"&building_id="+URLEncoder.encode(id,"UTF-8");
        }
        long ttl=campuses?CAMPUS_TTL:ROOM_TTL;
        Snapshot latest=cache.get(key);
        if(input.optBoolean("force")||latest==null||System.currentTimeMillis()-latest.time>=ttl) {
            JSONArray rows=fetch(path,body,type);
            if(!campuses) {
                for(int i=0;i<rows.length();i++) {
                    JSONArray rooms=rows.getJSONObject(i).optJSONArray("rooms");
                    if(rooms==null) continue;
                    for(int j=rooms.length()-1;j>=0;j--) {
                        JSONObject room=rooms.optJSONObject(j);
                        if(room==null||!LiveCampusValues.validBitmap(room.optString("occupy_units"))
                            ||(!input.optBoolean("includeSports")&&sportsRoom(room.optString("room_name"),room.optString("room_type")))) rooms.remove(j);
                    }
                }
            }
            latest=new Snapshot(rows);
            cache.put(key,latest);
        }
        return new JSONObject().put("rows",latest.data).put("fetchedAt",latest.time);
    }

    private static JSONArray fetch(String path,String body,String type) throws Exception {
        HttpsURLConnection connection=(HttpsURLConnection)new URL(BASE+path).openConnection();
        connection.setInstanceFollowRedirects(false);
        connection.setConnectTimeout(7000);
        connection.setReadTimeout(10000);
        connection.setRequestMethod("POST");
        connection.setRequestProperty("Content-Type",type+"; charset=UTF-8");
        connection.setRequestProperty("Accept","application/json");
        connection.setDoOutput(true);
        byte[] bytes=body.getBytes(StandardCharsets.UTF_8);
        connection.setFixedLengthStreamingMode(bytes.length);
        try {
            try(OutputStream stream=connection.getOutputStream()) {stream.write(bytes);}
            if(connection.getResponseCode()!=200) throw new IOException("Room service unavailable");
            ByteArrayOutputStream response=new ByteArrayOutputStream();
            try(InputStream stream=connection.getInputStream()) {
                byte[] buffer=new byte[4096];
                for(int size;(size=stream.read(buffer))!=-1;) {
                    if(response.size()+size>LIMIT) throw new IOException("Room response too large");
                    response.write(buffer,0,size);
                }
            }
            JSONObject envelope=new JSONObject(response.toString("UTF-8"));
            return new JSONArray(LiveCampusValues.decodeBusiness(envelope.getString("business_data")));
        } finally {connection.disconnect();}
    }
}

package cn.suyan.inbox;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.SystemClock;
import android.util.Base64;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import java.util.List;
import java.util.ArrayList;
import java.util.Arrays;
import java.net.URI;
import java.net.URLDecoder;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONArray;
import org.json.JSONObject;

final class UJingClient {
    private static final String API = "https://phoenix.ujing.online/api/v1/";
    // Public BO client-signing constant used by Huoyuuu/ujing-laundry.
    private static final String BO_SIGNING = "T3pAWrBqKzS2GC7LKQbIDN2xkWEYzTS/nrHdYfbTkHU=";
    private final SharedPreferences credentials;
    private long lastCaptcha = -60000L;

    UJingClient(Context context) {
        credentials = context.getSharedPreferences("ujing_session",Context.MODE_PRIVATE);
    }

    static boolean handles(String route) {
        return "ujing_captcha".equals(route) || "ujing_login".equals(route) || "ujing_status".equals(route)
            || "ujing_history".equals(route) || "ujing_running".equals(route) || "ujing_device_check".equals(route)
            || "ujing_logout".equals(route) || "ujing_search".equals(route) || "ujing_store".equals(route) || "ujing_device".equals(route);
    }

    synchronized JSONObject request(String route,JSONObject input) throws Exception {
        switch (route) {
            case "ujing_status":
                return status();
            case "ujing_logout":
                credentials.edit().clear().commit();
                return status();
            case "ujing_login": {
                String mobile = requireMobile(input);
                String captcha = input.optString("captcha");
                if (!captcha.matches("[0-9]{4,8}")) throw new Failure("请输入正确的验证码。");
                JSONObject login = new JSONObject().put("mobile",mobile).put("captcha",captcha);
                JSONObject result;
                try {
                    result=call("login",login,"",true);
                } catch (ApiFailure rejected) {
                    if(!LiveCampusValues.retryableLoginCode(rejected.code)) throw rejected;
                    result=call("login",login,"",false);
                } catch (HttpFailure rejected) {
                    if (rejected.status!=401&&rejected.status!=405) throw rejected;
                    result=call("login",login,"",false);
                }
                String token = result.optString("token");
                if (token.isEmpty() || token.length()>16384) throw new Failure("U净未返回有效登录状态。");
                if (!credentials.edit().putString("token",token).putString("mobile",mobile.substring(0,3)+"****"+mobile.substring(7)).commit())
                    throw new Failure("无法保存 U净登录状态。");
                return status();
            }
            case "ujing_captcha": {
                String mobile = requireMobile(input);
                long now = SystemClock.elapsedRealtime();
                if (now-lastCaptcha<60000) throw new Failure("请间隔 60 秒再获取验证码。");
                lastCaptcha = now;
                String nonce = UUID.randomUUID().toString().replace("-","");
                String timestamp = Long.toString(System.currentTimeMillis()/1000);
                Mac mac = Mac.getInstance("HmacSHA256");
                mac.init(new SecretKeySpec(BO_SIGNING.getBytes(StandardCharsets.UTF_8),"HmacSHA256"));
                String sig = Base64.encodeToString(mac.doFinal((nonce+timestamp).getBytes(StandardCharsets.UTF_8)),Base64.NO_WRAP);
                try {
                    call("wechat/captcha/create?mobile="+mobile+"&type=1&nonce="+nonce+"&timestamp="+timestamp+"&signature="+encode(sig),null,"",true);
                } catch (HttpFailure failure) {
                    if (failure.status!=404 && failure.status!=405) throw failure;
                    call("v1/captcha?mobile="+mobile+"&type=1",null,"",false);
                }
                return new JSONObject().put("sent",true);
            }
            case "ujing_search": {
                String keyword=input.optString("keyword").trim();
                if(keyword.length()>40) throw new Failure("搜索词过长。");
                double lat=input.optDouble("lat",28.1875);
                double lng=input.optDouble("lng",112.9445);
                if(!LiveCampusValues.validCoordinates(lat,lng)) throw new Failure("无法使用该定位。");
                String query="stores/near?lat="+lat+"&lont="+lng+"&scope=5000&page=1&size=100&mode=BA";
                JSONObject data=call(keyword.isEmpty()?query:query+"&keyword="+encode(keyword),null,token(),false);
                JSONArray raw=data.optJSONArray("storeList");
                if (raw==null) throw new Failure("U净未返回可用的楼层列表。");
                JSONArray stores=new JSONArray();
                for(int i=0;i<raw.length()&&stores.length()<100;i++) {
                    JSONObject store=raw.optJSONObject(i);
                    if (store==null||store.optString("id").isEmpty()||store.optString("name").isEmpty()) continue;
                    JSONObject result=new JSONObject().put("id",store.optString("id")).put("name",store.optString("name"));
                    JSONArray info=store.optJSONArray("storeInfo");
                    if(info!=null) {
                        int total=0,free=0;
                        for(int j=0;j<info.length();j++) {
                            JSONObject group=info.optJSONObject(j);
                            if(group!=null&&group.optInt("category")==1) {
                                total+=Math.max(0,group.optInt("num"));
                                free+=Math.max(0,group.optInt("access"));
                            }
                        }
                        result.put("total",total).put("free",Math.min(free,total));
                    }
                    stores.put(result);
                }
                return new JSONObject().put("stores",stores);
            }
            case "ujing_history": {
                JSONObject data=call("orders/history",null,token(),false,"BA");
                return new JSONObject().put("machines",historyMachines(data));
            }
            case "ujing_running": {
                JSONObject data=call("home/order/lastRunning",null,token(),false,"BA");
                return runningMachine(data);
            }
            case "ujing_device_check": {
                String qr=input.optString("qrUrl").trim(), id=input.optString("deviceId").trim();
                String auth=token();
                if(!qr.isEmpty()) {
                    if(!validWasherQr(qr)) throw new Failure("请输入 U净洗衣机的二维码链接。");
                    return scanWasher(qr,id,false,(url,appCode)->scanRequest(url,auth,appCode)).put("qrUrl",qr);
                }
                if(!LiveCampusValues.validDeviceCode(id))throw new Failure("请先绑定这台机器的二维码或设备编号。");
                try{
                    JSONObject data=call("app/washer/devices/program/info?deviceId="+encode(id),null,auth,false,"BA");
                    return machine(data).put("deviceId",id);
                }catch(ApiFailure failure){
                    if(!failure.reason.isEmpty())
                        return new JSONObject().put("deviceId",id).put("createOrderEnabled",false).put("reason",failure.reason);
                    throw new Failure("U净设备查询未返回状态（"+failure.code+"）。");
                }
            }
            case "ujing_device": {
                String kind=input.optString("kind"), value=input.optString("value");
                if(!LiveCampusValues.validDeviceCode(value)) throw new Failure("请输入有效的设备编号。");
                String auth=token();
                JSONObject detail;
                String id=value;
                if(!"storeId".equals(kind)) {
                    String qr=input.optString("qrUrl").trim();
                    if(!qr.isEmpty()&&!validWasherQr(qr))throw new Failure("请输入 U净机身二维码链接。");
                    JSONObject device=scanWasher(qr.isEmpty()?value:qr,"",true,
                        (url,appCode)->scanRequest(url,auth,appCode));
                    id=device.optString("storeId");
                    if(!LiveCampusValues.validDeviceCode(id)) throw new Failure("未能从设备编号确认楼层，请按校区查找。");
                }
                detail=call("app/washer/store/info?storeId="+encode(id),null,auth,false,"BA");
                JSONObject store=detail.optJSONObject("store");
                String name=detail.optString("name",detail.optString("storeName"));
                if(name.isEmpty()&&store!=null) name=store.optString("name",store.optString("storeName"));
                if(name.isEmpty()) throw new Failure("未找到该楼层名称，请按校区查找。");
                return storeSummary(detail, null).put("id",id).put("name",name);
            }
            case "ujing_store": {
                String id=input.optString("storeId");
                if(!id.matches("[A-Za-z0-9_-]{1,80}")) throw new Failure("无效的洗衣房编号。");
                String auth=token();
                JSONObject detail=call("app/washer/store/info?storeId="+encode(id),null,auth,false,"BA");
                return storeSummary(detail, type -> call(
                    "devices/reserve?storeId="+encode(id)+"&deviceTypeId="+encode(type),null,auth,false,"BA"));
            }
            default: throw new Failure("未知的 U净请求。");
        }
    }

    static boolean validWasherQr(String value) {
        if(value==null||value.length()>600)return false;
        try {
            java.net.URI url=new java.net.URI(value);
            String host=url.getHost();
            return ("http".equalsIgnoreCase(url.getScheme())||"https".equalsIgnoreCase(url.getScheme()))
                && url.getRawUserInfo()==null && url.getPort()==-1 && host!=null
                && ("q.ujing.com.cn".equalsIgnoreCase(host)||"ujing.online".equalsIgnoreCase(host)
                    ||host.toLowerCase(java.util.Locale.ROOT).endsWith(".ujing.online"));
        }catch(java.net.URISyntaxException invalid){return false;}
    }

    private JSONObject scanRequest(String url,String auth,String appCode) throws Exception {
        return call("devices/scanWasherCode",new JSONObject().put("qrCode",url),auth,false,appCode);
    }

    private static String qrCode(String qr) {
        if(!validWasherQr(qr))return "";
        String query=URI.create(qr).getRawQuery();
        if(query!=null)for(String part:query.split("&")){
            if(!part.startsWith("cd="))continue;
            try {
                String code=URLDecoder.decode(part.substring(3),"UTF-8");
                if(LiveCampusValues.validDeviceCode(code))return code;
            } catch(Exception invalid) {return "";}
        }
        return "";
    }

    static List<String> candidateWasherQrs(String qrOrCode) {
        List<String> urls=new ArrayList<>();
        boolean complete=validWasherQr(qrOrCode);
        if(complete)urls.add(qrOrCode);
        String code=complete?qrCode(qrOrCode):qrOrCode;
        if(!LiveCampusValues.validDeviceCode(code))return urls;
        // The validated alphabet contains only unreserved URL characters.
        String path=complete?URI.create(qrOrCode).getPath():"";
        if(!complete||path.contains("/6d/"))urls.add("https://q.ujing.com.cn/ucqrc/index.html?cd="+code);
        if(!complete||path.contains("/ucqrc/"))urls.add("http://q.ujing.com.cn/6d/index.html?cd="+code);
        return urls;
    }

    static List<String> alipayLaunchUrls(String qrUrl) {
        if(!validWasherQr(qrUrl))return java.util.Collections.emptyList();
        String base="alipays://platformapi/startapp?";
        try {
            String encoded=encode(qrUrl);
            String mini=base+"appId=2021002174638299&page=pages/home/home&query="+encode("qrCode="+encoded);
            String scan=base+"saId=10000007&qrcode="+encoded, alt=base+"appId=10000007&qrcode="+encoded;
            return URI.create(qrUrl).getPath().contains("/ucqrc/")?Arrays.asList(mini,scan,alt):Arrays.asList(scan,alt,mini);
        } catch(java.io.UnsupportedEncodingException impossible){throw new AssertionError(impossible);}
    }

    interface ScanLookup {JSONObject scan(String qr,String appCode) throws Exception;}

    static JSONObject scanWasher(String qr,String knownId,boolean needStore,ScanLookup lookup) throws Exception {
        JSONObject partial=null;
        Failure last=null;
        for(String url:candidateWasherQrs(qr))for(String appCode:new String[]{"BA","ZA"}) {
            try {
                JSONObject parsed=machine(lookup.scan(url,appCode));
                if(LiveCampusValues.validDeviceCode(parsed.optString(needStore?"storeId":"deviceId")))return parsed;
                if(partial==null||parsed.has("createOrderEnabled"))partial=parsed;
            } catch(ApiFailure rejected) {
                if(!rejected.reason.isEmpty()){
                    if(needStore)throw rejected;
                    return new JSONObject().put("deviceId",knownId).put("createOrderEnabled",false).put("reason",rejected.reason);
                }
                last=rejected;
            } catch(HttpFailure rejected) {last=rejected;}
        }
        // A sticker code is not necessarily the device ID. Keep it in qrUrl for later refresh.
        if(!needStore&&partial!=null)return partial.put("deviceId",knownId);
        if(last!=null)throw last;
        throw new Failure("未能从设备编号确认楼层，请按校区查找。");
    }

    private static String field(JSONObject row,String... keys) {
        if(row==null)return "";
        for(String key:keys) {
            String value=row.optString(key,"").trim();
            if(!value.isEmpty()&&!"null".equals(value))return value.substring(0,Math.min(value.length(),600));
        }
        return "";
    }

    static JSONObject machine(JSONObject data) throws Exception {
        JSONObject row=data.optJSONObject("result");
        if(row==null)row=data;
        JSONObject device=row.optJSONObject("device");
        if(device==null)device=row.optJSONObject("deviceInfo");
        if(device==null)device=row.optJSONObject("washer");
        JSONObject store=row.optJSONObject("store");
        if(store==null&&device!=null)store=device.optJSONObject("store");
        if(store==null)store=data.optJSONObject("store");
        String id=field(row,"deviceId","washerId","equipmentId","machineId");
        if(id.isEmpty())id=field(device,"deviceId","washerId","equipmentId","machineId","id");
        if(id.isEmpty()&&!row.has("orderId"))id=field(row,"id");
        String name=field(row,"deviceName","washerName","name");
        if(name.isEmpty())name=field(device,"deviceName","washerName","name");
        String no=field(row,"deviceNo","deviceNumber","washerNo");
        if(no.isEmpty())no=field(device,"deviceNo","deviceNumber","washerNo");
        String type=field(row,"deviceTypeName");
        if(type.isEmpty())type=field(device,"deviceTypeName","typeName");
        if(name.isEmpty()&&!no.isEmpty())name=no.matches("[0-9]+")?no+"号"+(type.isEmpty()?"洗衣机":type):no;
        String location=field(row,"storeName");
        if(location.isEmpty())location=field(store,"storeName","name");
        String storeId=field(row,"storeId");
        if(storeId.isEmpty())storeId=field(device,"storeId");
        if(storeId.isEmpty())storeId=field(store,"storeId","id");
        String qr=field(row,"qrUrl","qrCodeUrl","qrCode");
        if(qr.isEmpty())qr=field(device,"qrUrl","qrCodeUrl","qrCode");
        String reason=field(row,"reason","statusRemark");
        if(reason.isEmpty())reason=field(device,"reason","statusRemark");
        if(location.isEmpty())location=field(device,"storeName");
        String status=field(row,"status","deviceStatus");
        if(status.isEmpty())status=field(device,"status","deviceStatus");
        Object enabled=row.opt("createOrderEnabled");
        if(!(enabled instanceof Boolean)&&device!=null)enabled=device.opt("createOrderEnabled");
        JSONObject result=new JSONObject().put("deviceId",id).put("deviceName",name).put("deviceNo",no)
            .put("storeId",storeId).put("storeName",location).put("reason",reason).put("deviceStatus",status);
        if(validWasherQr(qr))result.put("qrUrl",qr);
        if(enabled instanceof Boolean)result.put("createOrderEnabled",enabled);
        return result;
    }

    static JSONArray historyMachines(JSONObject data) throws Exception {
        JSONArray orders=data.optJSONArray("orders");
        if(orders==null)orders=data.optJSONArray("records");
        if(orders==null)orders=data.optJSONArray("orderList");
        JSONArray machines=new JSONArray();
        java.util.Set<String> seen=new java.util.HashSet<>();
        for(int i=0;orders!=null&&i<orders.length()&&machines.length()<40;i++){
            JSONObject row=orders.optJSONObject(i);
            if(row==null)continue;
            JSONObject item=machine(row);
            String id=item.optString("deviceId"), no=item.optString("deviceNo"),name=item.optString("deviceName");
            String key=!id.isEmpty()?id:!no.isEmpty()?item.optString("storeName")+"/"+no:item.optString("qrUrl");
            if(key.isEmpty()||!seen.add(key))continue;
            if(name.isEmpty()&&!id.isEmpty())item.put("deviceName","设备 "+id);
            item.remove("deviceStatus");
            item.remove("createOrderEnabled");
            item.remove("reason");
            machines.put(item);
        }
        return machines;
    }

    static JSONObject runningMachine(JSONObject data) throws Exception {
        if(data.optLong("orderId",0)<=0)return new JSONObject();
        JSONObject result=machine(data);
        return result.put("running",true).put("minutes",(int)Math.ceil(Math.max(0,data.optInt("remainTime"))/60.0))
            .put("program",field(data,"workModel")).put("status",field(data,"statusRemark","status"));
    }

    static JSONObject deviceSummary(JSONArray raw) throws Exception {
        if (raw == null) throw new Failure("U净未返回洗衣机状态。");
        int free=0,total=0,wait=Integer.MAX_VALUE;
        for(int i=0;i<raw.length();i++) {
            JSONObject group=raw.optJSONObject(i);
            JSONObject row=group==null?null:group.optJSONObject("device");
            if(row==null) continue;
            String label=row.optString("deviceTypeName");
            if(label.contains("烘干")||label.contains("干衣")) continue;
            free+=Math.max(0,row.optInt("free"));
            total+=Math.max(0,row.optInt("total"));
            int minutes=row.optInt("waitTime");
            if(minutes>0) wait=Math.min(wait,minutes);
        }
        return new JSONObject().put("free",Math.min(free,total)).put("total",total).put("wait",wait==Integer.MAX_VALUE?0:wait);
    }

    interface ReserveLookup {
        JSONObject lookup(String deviceTypeId) throws Exception;
    }

    static JSONObject storeSummary(JSONObject detail, ReserveLookup reserve) throws Exception {
        JSONArray tags=detail.optJSONArray("deviceTags");
        if(tags==null)throw new Failure("U净未返回洗衣机状态。");
        int total=0, free=0, wait=Integer.MAX_VALUE;
        java.util.Set<String> types=new java.util.LinkedHashSet<>();
        for(int i=0;i<tags.length();i++){
            JSONObject tag=tags.optJSONObject(i);
            if(tag==null||tag.optString("deviceTypeName").matches(".*(?:烘干|干衣).*"))continue;
            int count=Math.max(0,tag.optInt("totalNum"));
            total+=count;
            free+=Math.min(count,Math.max(0,tag.optInt("idleNum")));
            String type=field(tag,"deviceTypeId");
            if(LiveCampusValues.validDeviceCode(type))types.add(type);
        }
        if(reserve!=null)for(String type:types){
            try{
                JSONObject data=reserve.lookup(type);
                int direct=data.optInt("waitTime");
                if(direct>0)wait=Math.min(wait,direct);
                JSONArray devices=data.optJSONArray("devices");
                if(devices!=null){
                    int nested=deviceSummary(devices).optInt("wait");
                    if(nested>0)wait=Math.min(wait,nested);
                }
            }catch(Exception unavailable){
                // Availability from store/info remains usable even when reservations are unavailable.
            }
        }
        return new JSONObject().put("free",free).put("total",total).put("wait",wait==Integer.MAX_VALUE?0:wait);
    }

    private JSONObject status() throws Exception {
        return new JSONObject().put("connected",!credentials.getString("token","").isEmpty())
            .put("mobile",credentials.getString("mobile",""));
    }

    private String token() throws Failure {
        String token=credentials.getString("token","");
        if(token.isEmpty()) throw new Failure("请先连接 U净洗衣账号。");
        return token;
    }

    private static String requireMobile(JSONObject input) throws Failure {
        String mobile=input.optString("mobile");
        if(!mobile.matches("1[0-9]{10}")) throw new Failure("请输入 11 位手机号。");
        return mobile;
    }

    private JSONObject call(String path,JSONObject body,String token,boolean bo) throws Exception {
        return call(path,body,token,bo,bo?"BO":"ZA");
    }

    private JSONObject call(String path,JSONObject body,String token,boolean bo,String appCode) throws Exception {
        HttpsURLConnection connection=(HttpsURLConnection)new URL(API+path).openConnection();
        connection.setInstanceFollowRedirects(false);
        connection.setConnectTimeout(9000);
        connection.setReadTimeout(12000);
        connection.setRequestProperty("Accept","application/json");
        connection.setRequestProperty("x-app-code",appCode);
        connection.setRequestProperty("x-app-version",bo?"1.1.0":"2.4.18");
        if(!token.isEmpty()) connection.setRequestProperty("Authorization","Bearer "+token);
        try {
            if(body!=null) {
                byte[] payload=body.toString().getBytes(StandardCharsets.UTF_8);
                connection.setRequestMethod("POST");
                connection.setDoOutput(true);
                connection.setFixedLengthStreamingMode(payload.length);
                connection.setRequestProperty("Content-Type","application/json; charset=utf-8");
                try(OutputStream stream=connection.getOutputStream()) {stream.write(payload);}
            }
            int status=connection.getResponseCode();
            if(status==401||status==403) {
                if(token.isEmpty()) throw new HttpFailure(status);
                credentials.edit().clear().commit();
                throw new Failure("U净登录已失效，请重新登录。");
            }
            if(status<200||status>=300) throw new HttpFailure(status);
            ByteArrayOutputStream bytes=new ByteArrayOutputStream();
            try(InputStream response=connection.getInputStream()) {
                byte[] buffer=new byte[4096];
                for(int size;(size=response.read(buffer))!=-1;) {
                    if(bytes.size()+size>1048576) throw new Failure("U净返回数据过大。");
                    bytes.write(buffer,0,size);
                }
            }
            JSONObject envelope=new JSONObject(bytes.toString("UTF-8"));
            int code=envelope.optInt("code",-1);
            if(bo&&"login".equals(path)&&code==401) throw new HttpFailure(401);
            if(code==401||code==403||code==429||code==-1) throw new Failure("U净未接受请求，请检查验证码、账号或稍后重试。");
            if(code!=0) throw new ApiFailure(code,field(envelope,"message","msg","reason"));
            JSONArray orders=envelope.optJSONArray("data");
            if("orders/history".equals(path)&&orders!=null)return new JSONObject().put("orders",orders);
            JSONObject data=envelope.optJSONObject("data");
            return data==null?new JSONObject():data;
        } finally {
            connection.disconnect();
        }
    }

    private static String encode(String value) throws java.io.UnsupportedEncodingException {
        return URLEncoder.encode(value,"UTF-8");
    }

    static class Failure extends Exception {
        Failure(String text) {super(text);}
    }
    static final class ApiFailure extends Failure {
        final int code;
        final String reason;
        ApiFailure(int code,String message) {
            super("U净未接受请求，请检查验证码、账号或稍后重试。");
            this.code=code;
            java.util.regex.Matcher match=java.util.regex.Pattern
                .compile("运行中|使用中|被占用|洗涤中|不可用|故障|维修|离线|停用|不能下单").matcher(message);
            reason=match.find()?match.group():"";
        }
    }

    static final class HttpFailure extends Failure {
        final int status;
        HttpFailure(int status) {super("U净服务暂时不可用（"+status+"）。");this.status=status;}
    }
}

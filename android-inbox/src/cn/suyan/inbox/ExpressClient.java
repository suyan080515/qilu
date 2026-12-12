package cn.suyan.inbox;

import android.content.Context;
import android.content.SharedPreferences;
import org.json.JSONArray;
import org.json.JSONObject;
import org.json.JSONTokener;
import javax.net.ssl.HttpsURLConnection;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.URL;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;

final class ExpressClient {
    static final String TAOBAO_API="https://h5api.m.taobao.com/";
    static final String JD_API="https://lop-proxy.jd.com/generateIdentityCode";
    private static final String PACKAGES="mtop.cainiao.pickup.search.queryMultiStationPackages";
    private static final String IDENTITY="mtop.cainiao.pickup.identity.getIdentityMessage";
    private static final Object SESSION_LOCK=new Object();
    static final String MOBILE_AGENT="Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
    private final SharedPreferences sessions;
    private final Transport transport;

    static final class Failure extends IllegalArgumentException {
        final boolean fatal;
        Failure(String message){this(message,false);}
        Failure(String message,boolean fatal){super(message);this.fatal=fatal;}
    }

    ExpressClient(Context context) {
        this(context.getSharedPreferences("express_session",Context.MODE_PRIVATE),ExpressClient::exchange);
    }

    ExpressClient(SharedPreferences sessions,Transport transport){
        this.sessions=sessions;
        this.transport=transport;
    }

    static boolean platform(String value) {
        return "taobao".equals(value)||"pdd".equals(value)||"jd".equals(value);
    }

    static boolean handles(String route) {
        return "express_status".equals(route)||"express_sync_all".equals(route)
            ||"express_identity".equals(route)||"express_logout".equals(route);
    }

    static String loginUrl(String platform) {
        switch(platform) {
            case "taobao": return "https://login.m.taobao.com/login.htm";
            case "pdd": return "https://mobile.yangkeduo.com/login.html";
            case "jd": return "https://plogin.m.jd.com/login/login";
            default: throw new IllegalArgumentException("未知快递平台。");
        }
    }

    static boolean loginHost(String platform,String host) {
        if(host==null)return false;
        switch(platform) {
            case "taobao": return suffix(host,"taobao.com")||suffix(host,"alibaba.com")||suffix(host,"alipay.com")
                ||suffix(host,"alicdn.com")||suffix(host,"tmall.com")||suffix(host,"tb.cn");
            case "pdd": return suffix(host,"yangkeduo.com")||suffix(host,"pinduoduo.com")||suffix(host,"pinduoduo.net");
            case "jd": return suffix(host,"jd.com")||suffix(host,"jd.hk");
            default: return false;
        }
    }

    static boolean ordersHost(String host) {
        return host!=null&&(loginHost("taobao",host)||suffix(host,"cainiao.com")
            ||loginHost("pdd",host)||loginHost("jd",host));
    }

    private static boolean suffix(String host,String domain) {
        return host.equals(domain)||host.endsWith("."+domain);
    }

    static Map<String,String> cookies(String cookie) {
        Map<String,String> result=new LinkedHashMap<>();
        if(cookie==null||cookie.length()>48000)return result;
        for(String token:cookie.split(";")){
            int eq=token.indexOf('=');
            if(eq>0){
                String name=token.substring(0,eq).trim(),value=token.substring(eq+1).trim();
                if(name.matches("[A-Za-z0-9_.$-]+")&&!value.isEmpty()&&!value.matches("(?s).*[\\p{Cntrl}].*"))
                    result.put(name,value);
            }
        }
        return result;
    }

    boolean connect(String platform,String raw) {
        Map<String,String> tokens=cookies(raw);
        String account;
        switch(platform){
            case "taobao":
                if(!tokens.containsKey("cookie2")||!tokens.containsKey("unb"))return false;
                account=tokens.getOrDefault("tracknick",tokens.get("unb"));break;
            case "pdd":
                String token=tokens.get("PDDAccessToken");
                if(token==null||!token.matches("[!-~]{1,4096}")||raw.matches("(?s).*\\p{Cntrl}.*"))return false;
                tokens.keySet().retainAll(java.util.Arrays.asList("PDDAccessToken","pdd_user_id"));
                account=tokens.getOrDefault("pdd_user_id","");break;
            case "jd":
                tokens=jdSession(tokens);
                if(tokens.isEmpty())return false;
                account=jdDisplayName(tokens.get("pin"));break;
            default: return false;
        }
        synchronized(SESSION_LOCK){
            sessions.edit().putString(platform,cookieHeader(tokens)).putString(platform+"_label",masked(account)).apply();
        }
        return true;
    }

    static Map<String,String> jdSession(Map<String,String> raw) {
        Map<String,String> selected=new LinkedHashMap<>();
        String key=raw.get("pt_key"),pin=raw.get("pin");
        if(pin==null||pin.isEmpty())pin=raw.get("pt_pin");
        if(key==null||key.isEmpty()||pin==null||pin.isEmpty())return selected;
        selected.put("pt_key",key);
        selected.put("pin",pin);
        return selected;
    }

    static String jdDisplayName(String pin) {
        try { return URLDecoder.decode(pin.replace("+","%2B"),"UTF-8"); }
        catch(java.io.UnsupportedEncodingException|IllegalArgumentException invalid) { return pin; }
    }

    private static String masked(String value) {
        if(value.length()<3||value.length()>80)return "已连接";
        return value.substring(0,1)+"***"+value.substring(value.length()-1);
    }

    boolean connected(String platform){return !sessions.getString(platform,"").isEmpty();}

    void disconnect(String platform){
        if(!platform(platform))throw new Failure("未知快递平台。");
        synchronized(SESSION_LOCK){sessions.edit().remove(platform).remove(platform+"_label").apply();}
    }

    private JSONObject status() throws Exception {
        JSONObject result=new JSONObject();
        for(String platform:new String[]{"taobao","pdd","jd"})result.put(platform,new JSONObject()
            .put("connected",!sessions.getString(platform,"").isEmpty())
            .put("label",sessions.getString(platform+"_label","")));
        return result;
    }

    JSONObject request(String route,JSONObject parameters) throws Exception {
        String platform=parameters.optString("platform");
        switch(route){
            case "express_status": return status();
            case "express_logout":
                disconnect(platform);
                return status();
            case "express_sync_all": return sync();
            case "express_identity":
                String session=sessions.getString(platform,"");
                if(session.isEmpty())throw new Failure("请先在「我的」连接快递账号。");
                if("taobao".equals(platform))return identity(taobao(IDENTITY,"{}",session),"XNST",180);
                if("jd".equals(platform)) {
                    Map<String,String> headers=new LinkedHashMap<>();
                    headers.put("ClientInfo","{\"client\":\"m\"}");
                    headers.put("AppParams","{\"appid\":\"2410\",\"ticket_type\":\"m\"}");
                    headers.put("LOP-DN","convenient-h5.jd.com");
                    Object response=transport.exchange(JD_API,cookieHeader(jdSession(cookies(session)))+";","[{\"source\":\"ConvenientH5\",\"jdPin\":-1}]",headers).value;
                    return identity(response,"JDM",1200);
                }
                throw new IllegalArgumentException("请在原 App 打开此平台身份码。");
            default: throw new IllegalArgumentException("未知快递请求。");
        }
    }

    private JSONObject sync() throws Exception {
        JSONObject results=new JSONObject();
        JSONArray items=new JSONArray();
        if(connected("taobao")){
            Map<String,JSONObject> seen=new LinkedHashMap<>();
            String error=null;
            boolean succeeded=false;
            for(String query:new String[]{"{\"stationType\":\"XY\",\"pageNo\":1,\"pageSize\":50}",
                    "{\"pageNo\":1,\"pageSize\":50}"}){
                String session=sessions.getString("taobao","");
                if(session.isEmpty())break;
                try {
                    appendPackages(taobao(PACKAGES,query,session),items,seen);
                    succeeded=true;
                }catch(Failure failure){
                    if("stationType".equals(failure.getMessage()))continue;
                    error=failure.getMessage();
                    if(failure.fatal)break;
                }catch(Exception failure){
                    error="淘宝/菜鸟连接失败，请检查网络。";
                }
            }
            JSONObject status=new JSONObject().put("count",items.length());
            if(!succeeded&&error==null)error="淘宝/菜鸟查询失败，请打开驿站与待收货读取本页。";
            if(error!=null)status.put("error",error);
            results.put("taobao",status);
        }
        return new JSONObject().put("items",items).put("results",results);
    }

    private JSONObject taobao(String api,String data,String raw) throws Exception {
        Map<String,String> jar=cookies(raw);
        Map<String,String> headers=new LinkedHashMap<>();
        headers.put("Referer","https://pages-fast.m.taobao.com/");
        headers.put("User-Agent",MOBILE_AGENT);
        headers.put("Accept","application/json");
        String expected=raw;
        for(int attempt=0;attempt<2;attempt++){
            long t=System.currentTimeMillis();
            String token=jar.getOrDefault("_m_h5_tk","").split("_",2)[0];
            Response response=transport.exchange(taobaoAddress(api,data,t,token),cookieHeader(jar),null,headers);
            String before=cookieHeader(jar);
            mergeTaobaoTokens(jar,response.cookies);
            String after=cookieHeader(jar);
            if(!before.equals(after)){
                synchronized(SESSION_LOCK){
                    if(expected.equals(sessions.getString("taobao","")))sessions.edit().putString("taobao",after).apply();
                }
                expected=after;
            }
            if(!(response.value instanceof JSONObject))break;
            JSONObject root=(JSONObject)response.value;
            String ret=String.valueOf(root.optJSONArray("ret"));
            String details=root.toString();
            String error=taobaoError(details);
            if(ret.contains("SUCCESS")&&error.isEmpty())return root;
            boolean changed=!before.equals(after)&&response.cookies.containsKey("_m_h5_tk");
            if(attempt==0&&changed&&ret.matches("(?s).*TOKEN_(?:EMPTY|EXOIRED|EXPIRED).*"))continue;
            if(!error.isEmpty())throw new Failure(error,true);
            if(!ret.contains("SUCCESS")&&details.contains("stationType"))throw new Failure("stationType");
            break;
        }
        throw new Failure("淘宝/菜鸟暂不可用，请重新登录或打开淘宝 App 亮码。");
    }

    static String taobaoAddress(String api,String data,long time,String token) throws Exception {
        return TAOBAO_API+"h5/"+api.toLowerCase(Locale.ROOT)+"/1.0/?jsv=2.6.1&appKey=12574478&t="+time+
            "&sign="+sign(token,time,data)+"&api="+encode(api)+"&v=1.0&type=originaljson&dataType=json&needLogin=true&data="+encode(data);
    }

    static void mergeTaobaoTokens(Map<String,String> jar,Map<String,String> received){
        for(String key:new String[]{"_m_h5_tk","_m_h5_tk_enc"})
            if(received.containsKey(key))jar.put(key,received.get(key));
    }

    static String taobaoError(String details){
        if(details.matches("(?is).*(RGV587|USER_VALIDATE|SECURITY_CHECK|访问受限|滑块).*"))return "手淘触发安全校验，请点「查驿站 / 待收货」或打开原 App";
        if(details.contains("waybill-5026")||details.contains("手淘用户不存在"))
            return "该淘宝号尚未在手淘激活菜鸟驿站，请直接打开淘宝 App 亮码";
        if(details.contains("SESSION_EXPIRED")||details.matches("(?s).*TOKEN_(?:EMPTY|EXOIRED|EXPIRED).*"))
            return "淘宝登录已过期，请重新登录或直接打开淘宝 App 亮码";
        if(details.contains("FAIL_SYS_ILLEGAL_ACCESS"))return "当前需在淘宝 App 内亮码";
        return "";
    }

    static String sign(String token,long time,String data) throws Exception {
        byte[] digest=MessageDigest.getInstance("MD5").digest((token+"&"+time+"&12574478&"+data).getBytes(StandardCharsets.UTF_8));
        StringBuilder hex=new StringBuilder(32);
        for(byte value:digest){
            hex.append(Character.forDigit((value>>4)&15,16));
            hex.append(Character.forDigit(value&15,16));
        }
        return hex.toString();
    }

    static JSONArray packages(JSONObject root) throws Exception {
        JSONArray result=new JSONArray();
        appendPackages(root,result,new LinkedHashMap<>());
        return result;
    }

    private static JSONArray firstList(JSONObject object,String... keys){
        for(String key:keys){
            JSONArray list=object.optJSONArray(key);
            if(list!=null&&list.length()>0)return list;
        }
        return null;
    }

    private static void appendPackages(JSONObject root,JSONArray result,Map<String,JSONObject> seen) throws Exception {
        JSONObject outer=root.optJSONObject("data");
        JSONObject inner=outer==null?null:outer.optJSONObject("data");
        if(inner==null)inner=outer;
        if(inner==null)inner=root;
        JSONArray groups=firstList(inner,"stationPackageAssembleList","stationList");
        if(groups==null)groups=new JSONArray().put(inner);
        for(int i=0;i<groups.length();i++){
            JSONObject group=groups.optJSONObject(i);
            if(group==null)continue;
            JSONArray children=group.optJSONArray("groupList");
            if(children==null||children.length()==0){
                appendRows(group,group,result,seen);
            }else{
                for(int j=0;j<children.length();j++){
                    JSONObject child=children.optJSONObject(j);
                    if(child!=null)appendRows(group,child,result,seen);
                }
            }
        }
    }

    private static String field(JSONObject object,String... keys){
        if(object!=null)for(String key:keys){
            String value=object.optString(key,"").trim();
            if(!value.isEmpty()&&!"null".equalsIgnoreCase(value))return value;
        }
        return "";
    }

    private static void appendRows(JSONObject group,JSONObject child,JSONArray result,Map<String,JSONObject> seen) throws Exception {
        JSONObject station=group.optJSONObject("stationMessageDTO");
        JSONArray rows=firstList(child,"certainPickupWaybillList","packageList","waybillList");
        for(int j=0;rows!=null&&j<rows.length();j++){
            JSONObject row=rows.optJSONObject(j);
            if(row==null)continue;
            String status=field(row,"status");
            if((!status.isEmpty()&&!"3".equals(status))||!field(row,"signTime").isEmpty()
                    ||"true".equalsIgnoreCase(field(row,"pickedWaybill")))continue;
            String code=field(row,"pickupCode"),waybill=field(row,"waybillNo");
            String location=field(station,"stationName"),address=field(station,"stationAddress","address");
            for(JSONObject source:new JSONObject[]{group,row.optJSONObject("stationMessageDTO"),row}){
                if(location.isEmpty())location=field(source,"stationName");
                if(address.isEmpty())address=field(source,"stationAddress","address");
            }
            String tail=waybill.length()>=5?waybill.substring(waybill.length()-5):"";
            boolean fallback=code.isEmpty()||code.matches("[*＊]+");
            if(fallback){
                if(!tail.matches("[0-9]{5}"))continue;
                code=tail;
            }
            if(code.length()>32)continue;
            String billKey="waybill/"+waybill, pickupKey="pickup/"+location+"/"+code;
            JSONObject item=waybill.isEmpty()?null:seen.get(billKey);
            if(item==null&&!fallback)item=seen.get(pickupKey);
            if(item==null){
                if(result.length()>=100)continue;
                item=new JSONObject().put("code",code).put("platform","菜鸟").put("station",location)
                    .put("address",address).put("tail",tail).put("codeType",fallback?"waybill5":"pickup")
                    .put("courier",row.optString("upCpCode")).put("waybill",waybill);
                result.put(item);
            }else{
                if(item.optString("address").isEmpty())item.put("address",address);
                if(item.optString("station").isEmpty())item.put("station",location);
                if(item.optString("waybill").isEmpty())item.put("waybill",waybill).put("tail",tail);
                if(!fallback&&"waybill5".equals(item.optString("codeType")))
                    item.put("code",code).put("codeType","pickup");
            }
            if(!waybill.isEmpty())seen.put(billKey,item);
            if(!fallback)seen.put(pickupKey,item);
        }
    }

    static JSONObject identity(Object response,String prefix,int seconds) throws Exception {
        String code=findIdentity(response,prefix,0);
        if(code.isEmpty())throw new Failure("平台暂未返回有效身份码，请在原 App 亮码。");
        return new JSONObject().put("code",code).put("seconds",seconds).put("expiresAt",System.currentTimeMillis()+seconds*1000L);
    }

    private static String findIdentity(Object response,String prefix,int depth) {
        if(depth>7)return "";
        if(response instanceof JSONObject){
            JSONObject object=(JSONObject)response;
            String code=object.optString("identityCode");
            if(code.startsWith(prefix)&&code.length()<=512&&code.matches("[ -~]+"))return code;
            for(java.util.Iterator<String> keys=object.keys();keys.hasNext();){
                String nested=findIdentity(object.opt(keys.next()),prefix,depth+1);
                if(!nested.isEmpty())return nested;
            }
        }else if(response instanceof JSONArray){
            JSONArray array=(JSONArray)response;
            for(int i=0;i<array.length()&&i<20;i++){
                String nested=findIdentity(array.opt(i),prefix,depth+1);
                if(!nested.isEmpty())return nested;
            }
        }
        return "";
    }

    private static String encode(String value) throws Exception {return URLEncoder.encode(value,"UTF-8");}
    private static String cookieHeader(Map<String,String> tokens) {
        StringBuilder result=new StringBuilder();
        for(Map.Entry<String,String> token:tokens.entrySet()){
            if(result.length()!=0)result.append("; ");
            result.append(token.getKey()).append('=').append(token.getValue());
        }
        return result.toString();
    }

    interface Transport {
        Response exchange(String address,String cookie,String body,Map<String,String> headers) throws Exception;
    }

    static final class Response {
        final Object value;
        final Map<String,String> cookies;
        Response(Object value,Map<String,String> cookies){this.value=value;this.cookies=cookies;}
    }

    private static Response exchange(String address,String cookie,String body,Map<String,String> headers) throws Exception {
        HttpsURLConnection connection=(HttpsURLConnection)new URL(address).openConnection();
        connection.setInstanceFollowRedirects(false);
        connection.setConnectTimeout(7000);
        connection.setReadTimeout(8000);
        connection.setUseCaches(false);
        connection.setRequestProperty("Accept","application/json");
        connection.setRequestProperty("Cookie",cookie);
        for(Map.Entry<String,String> header:headers.entrySet())connection.setRequestProperty(header.getKey(),header.getValue());
        try {
            if(body!=null){
                connection.setRequestMethod("POST");
                connection.setRequestProperty("Content-Type","application/json;charset=UTF-8");
                connection.setDoOutput(true);
                try(java.io.OutputStream output=connection.getOutputStream()){output.write(body.getBytes(StandardCharsets.UTF_8));}
            }
            if(connection.getResponseCode()!=200)throw new IllegalArgumentException("快递平台暂不可用。");
            Map<String,String> received=new LinkedHashMap<>();
            for(Map.Entry<String,java.util.List<String>> header:connection.getHeaderFields().entrySet())
                if("Set-Cookie".equalsIgnoreCase(header.getKey()))for(String value:header.getValue())
                    received.putAll(cookies(value.split(";",2)[0]));
            try(InputStream input=connection.getInputStream();ByteArrayOutputStream data=new ByteArrayOutputStream()){
                byte[] buffer=new byte[4096];
                for(int count;(count=input.read(buffer))!=-1;){
                    if(data.size()+count>1024*1024)throw new IllegalArgumentException("快递平台返回的数据过多。");
                    data.write(buffer,0,count);
                }
                return new Response(new JSONTokener(data.toString("UTF-8")).nextValue(),received);
            }
        }finally {connection.disconnect();}
    }
}

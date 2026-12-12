package cn.suyan.inbox;

import android.content.SharedPreferences;
import java.lang.reflect.Proxy;
import java.net.URI;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;

public final class QiluV090Test {
    private static int checks;

    private static void verify(boolean pass) {
        checks++;
        if(!pass)throw new AssertionError("Qilu v0.9 fixture check "+checks+" failed.");
    }

    public static void main(String[] args) throws Exception {
        clearPlatformCookies();
        updateTaobaoSession();
        System.out.println("QiluV090Test PASS ("+checks+" checks)");
    }

    private static void clearPlatformCookies() {
        Set<String> allHosts=new HashSet<>();
        for(String platform:new String[]{"taobao","jd","academic"}){
            Set<String> own=new HashSet<>(Arrays.asList(WebSessionCleaner.domains(platform)));
            verify(own.stream().noneMatch(allHosts::contains));
            allHosts.addAll(own);
            Set<String> erased=new HashSet<>();
            Set<String> paths=new HashSet<>();
            WebSessionCleaner.expireCookies(platform,new WebSessionCleaner.CookieAccess(){
                @Override public String read(String url) {
                    if(!own.contains(URI.create(url).getHost()))throw new AssertionError("Foreign cookie read.");
                    return "session=fixture; preference=fixture";
                }

                @Override public void expire(String url,String header) {
                    String host=URI.create(url).getHost();
                    if(!own.contains(host)||!header.contains("Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT"))
                        throw new AssertionError("Invalid cookie expiry.");
                    if(header.contains("; Domain=")&&!own.contains(header.split("; Domain=")[1]))
                        throw new AssertionError("Foreign cookie domain.");
                    erased.add(host);
                    paths.add(header.split("Path=")[1].split(";")[0]);
                }
            });
            verify(erased.equals(own));
            verify(paths.contains("/")&&paths.size()>1);
        }
    }

    private static void updateTaobaoSession() throws Exception {
        Map<String,String> values=new HashMap<>();
        SharedPreferences.Editor editor=(SharedPreferences.Editor)Proxy.newProxyInstance(
            QiluV090Test.class.getClassLoader(),new Class<?>[]{SharedPreferences.Editor.class},(proxy,method,args)->{
                switch(method.getName()){
                    case "putString":values.put((String)args[0],(String)args[1]);return proxy;
                    case "remove":values.remove((String)args[0]);return proxy;
                    case "apply":return null;
                    default:throw new UnsupportedOperationException(method.getName());
                }
            });
        SharedPreferences prefs=(SharedPreferences)Proxy.newProxyInstance(QiluV090Test.class.getClassLoader(),
            new Class<?>[]{SharedPreferences.class},(proxy,method,args)->{
                if("edit".equals(method.getName()))return editor;
                if("getString".equals(method.getName()))return values.getOrDefault((String)args[0],(String)args[1]);
                throw new UnsupportedOperationException(method.getName());
            });
        int[] calls={0};
        ExpressClient client=new ExpressClient(prefs,(url,cookie,body,headers)->{
            verify(url.contains("&needLogin=true&"));
            verify(headers.get("User-Agent").contains("Mobile Safari"));
            verify("application/json".equals(headers.get("Accept")));
            if(calls[0]++==0){
                verify(cookie.contains("_m_h5_tk=old_fixture"));
                Map<String,String> fresh=ExpressClient.cookies("_m_h5_tk=new_fixture; _m_h5_tk_enc=new_enc");
                return new ExpressClient.Response(new JSONObject().put("ret",new JSONArray().put("FAIL_SYS_TOKEN_EXPIRED")),fresh);
            }
            verify(cookie.contains("_m_h5_tk=new_fixture")&&cookie.contains("_m_h5_tk_enc=new_enc"));
            verify(values.get("taobao").contains("_m_h5_tk=new_fixture"));
            Map<String,String> latest=ExpressClient.cookies("_m_h5_tk=latest_fixture; _m_h5_tk_enc=latest_enc");
            return new ExpressClient.Response(new JSONObject().put("ret",new JSONArray().put("SUCCESS"))
                .put("data",new JSONObject().put("identityCode","XNSTfixture")),latest);
        });
        verify(client.connect("taobao","cookie2=placeholder; unb=fixture; _m_h5_tk=old_fixture; _m_h5_tk_enc=old_enc"));
        verify(client.connect("jd","pt_key=placeholder; pt_pin=fixture"));
        JSONObject response=client.request("express_identity",new JSONObject().put("platform","taobao"));
        verify("XNSTfixture".equals(response.getString("code"))&&calls[0]==2);
        verify(values.get("taobao").contains("_m_h5_tk=latest_fixture")&&values.get("taobao").contains("_m_h5_tk_enc=latest_enc"));
        client.disconnect("taobao");
        verify(!client.connected("taobao")&&client.connected("jd"));
        verify(ExpressClient.taobaoError("waybill-5026").contains("尚未在手淘激活"));
        verify(ExpressClient.taobaoError("SESSION_EXPIRED").contains("登录已过期"));
        verify(ExpressClient.taobaoError("FAIL_SYS_ILLEGAL_ACCESS").contains("App 内亮码"));
    }
}


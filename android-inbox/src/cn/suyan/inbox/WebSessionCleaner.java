package cn.suyan.inbox;

import android.content.Context;
import android.webkit.CookieManager;
import android.webkit.WebStorage;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

final class WebSessionCleaner {
    private static final String EXPIRED="=; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Secure; Path=";

    static String[] domains(String platform) {
        switch(platform){
            case "taobao":return new String[]{"taobao.com","m.taobao.com","login.m.taobao.com",
                "h5api.m.taobao.com","pages-fast.m.taobao.com","tmall.com","alibaba.com","alipay.com","tb.cn"};
            case "pdd":return new String[]{"yangkeduo.com","mobile.yangkeduo.com","pinduoduo.com","m.pinduoduo.com","pinduoduo.net","m.pinduoduo.net"};
            case "jd":return new String[]{"wqs.jd.com","jd.com","m.jd.com","home.m.jd.com","plogin.m.jd.com","lop-proxy.jd.com","jd.hk"};
            case "academic":return new String[]{"hunnu.edu.cn","jwglnew.hunnu.edu.cn","login.hunnu.edu.cn",
                "oauth2.hunnu.edu.cn","jfsd.hunnu.edu.cn","vweb.hunnu.edu.cn","cgyyxt.hunnu.edu.cn","e.hunnu.edu.cn"};
            default:throw new IllegalArgumentException("未知登录平台。");
        }
    }

    interface CookieAccess {
        String read(String url);
        void expire(String url,String header);
    }

    static void expireCookies(String platform,CookieAccess access) {
        String[] hosts=domains(platform);
        Set<String> scope=new LinkedHashSet<>();
        Collections.addAll(scope,hosts);
        for(String host:hosts){
            String origin="https://"+host;
            for(String endpoint:paths(host)){
                for(String name:ExpressClient.cookies(access.read(origin+endpoint)).keySet()){
                    for(String path:prefixes(endpoint)){
                        String header=name+EXPIRED+path;
                        access.expire(origin+endpoint,header);
                        if(name.startsWith("__Host-"))continue;
                        for(String domain:scope){
                            if(host.equals(domain)||host.endsWith("."+domain)){
                                access.expire(origin+endpoint,header+"; Domain="+domain);
                            }
                        }
                    }
                }
            }
        }
    }

    private static String[] paths(String host) {
        if(ExpressClient.loginHost("pdd",host))return new String[]{"/","/login.html","/mdkd/package","/orders.html"};
        if("wqs.jd.com".equals(host))return new String[]{"/","/order/orderlist_merge.shtml"};
        if("login.m.taobao.com".equals(host))return new String[]{"/","/login.htm","/login","/login/"};
        if("h5api.m.taobao.com".equals(host))return new String[]{"/","/h5/mtop.cainiao.pickup.identity.getidentitymessage/1.0/",
            "/h5/mtop.cainiao.pickup.search.querymultistationpackages/1.0/"};
        if("plogin.m.jd.com".equals(host))return new String[]{"/","/login/login","/cgi-bin/"};
        if("lop-proxy.jd.com".equals(host))return new String[]{"/","/generateIdentityCode"};
        if("jwglnew.hunnu.edu.cn".equals(host))return new String[]{"/","/app-web/","/eams/","/app-ws/ws/app-service/oauth-login/sso-index"};
        if("jfsd.hunnu.edu.cn".equals(host))return new String[]{"/","/wx/oauth2/login","/wx/"};
        return new String[]{"/","/login","/login/","/cas/login","/oauth2/"};
    }

    private static List<String> prefixes(String path) {
        List<String> result=new ArrayList<>();
        result.add("/");
        for(int i=1;i<path.length();i++){
            if(path.charAt(i)=='/'){
                result.add(path.substring(0,i));
                result.add(path.substring(0,i+1));
            }
        }
        if(!result.contains(path))result.add(path);
        return result;
    }

    static void clear(Context context,String platform,Runnable done) {
        CookieManager cookies=CookieManager.getInstance();
        expireCookies(platform,new CookieAccess(){
            public String read(String url){return cookies.getCookie(url);}
            public void expire(String url,String header){cookies.setCookie(url,header);}
        });
        cookies.flush();
        String[] hosts=domains(platform);
        for(String host:hosts)WebStorage.getInstance().deleteOrigin("https://"+host);
        done.run();
    }
}

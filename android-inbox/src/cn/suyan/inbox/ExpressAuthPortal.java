package cn.suyan.inbox;

import android.app.Activity;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.CookieManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

public final class ExpressAuthPortal extends Activity {
    static final String PLATFORM="expressPlatform";
    private String platform;
    private boolean orders;
    static boolean validMode(String mode){
        return "orders".equals(mode)||ExpressClient.platform(mode);
    }
    static final String ORDER_TOKEN="orderToken";
    // Only a random handle crosses Binder. Page bodies stay in this process until consumed.
    static final class OrderBatch {
        private static OrderBatch pending;
        private final java.util.LinkedHashSet<String> pages=new java.util.LinkedHashSet<>();
        final String token=java.util.UUID.randomUUID().toString();

        static OrderBatch open(String saved){
            if(pending!=null&&pending.token.equals(saved))return pending;
            return pending=new OrderBatch();
        }
        int size(){return pages.size();}
        boolean add(String text){
            if(text==null||text.trim().isEmpty()||size()>=20)return false;
            return pages.add(text.substring(0,Math.min(text.length(),32000)).trim());
        }
        static String take(String token){
            if(pending==null||!pending.token.equals(token))return null;
            String json=new org.json.JSONArray(pending.pages).toString();
            pending=null;
            return json;
        }
    }
    private OrderBatch batch;
    private TextView banner;
    private final Runnable hideBanner=()->banner.setVisibility(android.view.View.GONE);

    private void publishBatch(){
        setResult(RESULT_OK,new android.content.Intent().putExtra(ORDER_TOKEN,batch.token));
        instruction.setText("已读 "+batch.size()+" 页，可切换订单继续读取，或点左上角「返回」导入。");
    }

    private void showBanner(String message){
        if(banner==null){
            banner=new TextView(this);
            int gap=Math.round(12*getResources().getDisplayMetrics().density);
            banner.setGravity(android.view.Gravity.CENTER);
            banner.setPadding(gap,gap,gap,gap);
            banner.setTextColor(Color.WHITE);
            banner.setAccessibilityLiveRegion(android.view.View.ACCESSIBILITY_LIVE_REGION_POLITE);
            android.graphics.drawable.GradientDrawable bg=new android.graphics.drawable.GradientDrawable();
            bg.setColor(0xff1f6e58);
            bg.setCornerRadius(gap);
            banner.setBackground(bg);
            FrameLayout.LayoutParams params=new FrameLayout.LayoutParams(-2,-2,android.view.Gravity.TOP|android.view.Gravity.CENTER_HORIZONTAL);
            params.setMargins(gap,gap,gap,0);
            browserHost.addView(banner,params);
        }
        banner.setText(message);
        banner.setVisibility(android.view.View.VISIBLE);
        handler.removeCallbacks(hideBanner);
        handler.postDelayed(hideBanner,2500);
    }

    @Override protected void onSaveInstanceState(Bundle state){
        super.onSaveInstanceState(state);
        if(batch!=null)state.putString(ORDER_TOKEN,batch.token);
    }

    private void readOrders(){
        String url=web==null?null:web.getUrl();
        if(!orders||!ready||url==null||!allowed(Uri.parse(url))){
            instruction.setText("页面尚未就绪，请稍后重试。");
            return;
        }
        web.evaluateJavascript("document.body.innerText.slice(0,32000)",raw->{
            if(isFinishing()||web==null||!ready||!url.equals(web.getUrl()))return;
            try{
                if(raw==null||"null".equals(raw))throw new IllegalStateException();
                String text=new org.json.JSONArray("["+raw+"]").getString(0);
                if(text.trim().isEmpty()){instruction.setText("还没有可读取的文字，请稍后重试。");return;}
                if(!batch.add(text)){
                    showBanner(batch.size()>=20?"已达 20 页上限，请返回导入。":"本页已读取，无需重复添加。");
                    return;
                }
                publishBatch();
                showBanner("已读取本页快递信息（本次已读 "+batch.size()+" 页）");
            }catch(Exception ignored){instruction.setText("页面尚未就绪，请稍后重试。");}
        });
    }
    private WebView web;
    private TextView instruction;
    private boolean cleaning;
    private FrameLayout browserHost;
    private final android.os.Handler handler=new android.os.Handler(android.os.Looper.getMainLooper());
    private final Runnable check=new Runnable(){
        @Override public void run(){
            if(!isFinishing()&&!isDestroyed()&&!finishIfConnected())handler.postDelayed(this,950);
        }
    };

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        platform=getIntent().getStringExtra(PLATFORM);
        if(!validMode(platform)){finish();return;}
        orders="orders".equals(platform);
        LinearLayout page=new LinearLayout(this);
        page.setOrientation(LinearLayout.VERTICAL);
        page.setBackgroundColor(0xfff5f7f4);
        String brand="taobao".equals(platform)?"淘宝":"pdd".equals(platform)?"拼多多":"京东";
        PortalBar bar=new PortalBar(this,page,orders?"待收货快递":brand+"登录",
            orders?"读取本页":"切换账号",null);
        if(!orders)bar.back.setOnClickListener(v->onBackPressed());
        instruction=bar.status;
        instruction.setText("请在"+brand+"官方页面登录，连接后自动返回。");
        if(orders)addTabs(page);
        bar.primary.setOnClickListener(v->{if(orders)readOrders();else restartLogin();});
        browserHost=new FrameLayout(this);
        page.addView(browserHost,new LinearLayout.LayoutParams(-1,0,1));
        setContentView(page);
        if(orders)batch=OrderBatch.open(state==null?null:state.getString(ORDER_TOKEN));
        openLogin();
        if(orders&&batch.size()>0)publishBatch();
    }

    static final String ORDERS_URL="https://main.m.taobao.com/olist/index.html?tabCode=waitConfirm";
    static final String[] URLS={ORDERS_URL,"https://mobile.yangkeduo.com/orders.html?type=3",
        "https://wqs.jd.com/order/orderlist_merge.shtml?orderType=waitReceipt"};
    static final String[] LABELS={"淘宝待收货","拼多多待收货","京东待收货"};
    private static final String[] HINTS={
        "打开淘宝商品的物流详情，点「读取本页」。",
        "打开拼多多待收货订单的物流详情，点「读取本页」。",
        "打开京东待收货订单的物流详情，点「读取本页」。"
    };
    private final TextView[] tabs=new TextView[URLS.length];
    private boolean ready;

    private void addTabs(LinearLayout page){
        LinearLayout strip=new LinearLayout(this);
        strip.setOrientation(LinearLayout.HORIZONTAL);
        strip.setBackgroundColor(Color.WHITE);
        float density=getResources().getDisplayMetrics().density;
        page.addView(strip,-1,Math.round(48*density));
        for(int i=0;i<tabs.length;i++){
            final int index=i;
            TextView tab=tabs[i]=new android.widget.Button(this);
            tab.setText(LABELS[i]);
            tab.setSingleLine(true);
            tab.setPadding(0,0,0,0);
            tab.setTextSize(14);
            if(android.os.Build.VERSION.SDK_INT>=26)tab.setAutoSizeTextTypeUniformWithConfiguration(10,14,1,android.util.TypedValue.COMPLEX_UNIT_DIP);
            tab.setOnClickListener(v->openTab(index));
            strip.addView(tab,new LinearLayout.LayoutParams(0,-1,1));
        }
    }

    private void openTab(int index){
        String url=URLS[index];
        if(web==null||!allowed(Uri.parse(url)))return;
        for(int i=0;i<tabs.length;i++){
            boolean active=i==index;
            TextView tab=tabs[i];
            tab.setSelected(active);
            tab.setTextColor(active?0xff1f6e58:0xff5b6660);
            android.graphics.drawable.LayerDrawable background=new android.graphics.drawable.LayerDrawable(
                new android.graphics.drawable.Drawable[]{
                    new android.graphics.drawable.ColorDrawable(active?0xffeaf4f0:Color.WHITE),
                    new android.graphics.drawable.ColorDrawable(active?0xff1f6e58:Color.TRANSPARENT)
                });
            background.setLayerGravity(1,android.view.Gravity.BOTTOM|android.view.Gravity.FILL_HORIZONTAL);
            background.setLayerHeight(1,Math.round(2*getResources().getDisplayMetrics().density));
            tab.setBackground(background);
        }
        ready=false;
        instruction.setText(HINTS[index]+(batch.size()>0?" 已读 "+batch.size()+" 页，返回导入。":""));
        web.loadUrl(url);
    }

    private void openLogin(){
        web=new WebView(this);
        web.setBackgroundColor(Color.WHITE);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setUserAgentString(ExpressClient.MOBILE_AGENT);
        web.setWebChromeClient(new android.webkit.WebChromeClient());
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(false);
        web.getSettings().setJavaScriptCanOpenWindowsAutomatically(false);
        web.getSettings().setMixedContentMode(android.webkit.WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web,true);
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest request){
                Uri uri=request.getUrl();
                if("https".equalsIgnoreCase(uri.getScheme()))return request.isForMainFrame()&&!allowed(uri);
                if(view==web&&request.isForMainFrame()&&allowed(Uri.parse(view.getUrl()==null?"":view.getUrl()))
                        &&externalAllowed(uri.getScheme(),request.hasGesture()))launch(uri);
                return true;
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view,WebResourceRequest request){
                if(!request.isForMainFrame()||allowed(request.getUrl()))return null;
                return new WebResourceResponse("text/plain","UTF-8",403,"Blocked",java.util.Collections.emptyMap(),
                    new java.io.ByteArrayInputStream(new byte[0]));
            }
            @Override public void onPageStarted(WebView view,String address,android.graphics.Bitmap icon){
                ready=false;
                if(!allowed(Uri.parse(address)))view.stopLoading();
            }
            @Override public void onPageFinished(WebView view,String address){
                CookieManager.getInstance().flush();
                if(view==web&&address!=null&&address.equals(view.getUrl())&&allowed(Uri.parse(address))){
                    ready=true;
                    finishIfConnected();
                }
            }
        });
        browserHost.addView(web,new FrameLayout.LayoutParams(-1,-1));
        if(orders)openTab(0);
        else web.loadUrl(ExpressClient.loginUrl(platform));
    }

    static boolean externalAllowed(String scheme,boolean gesture){
        return gesture&&("pinduoduo".equals(scheme)||"taobao".equals(scheme)||"tbopen".equals(scheme)
            ||"openjd".equals(scheme)||"openapp.jdmobile".equals(scheme));
    }

    private void launch(Uri uri){
        String scheme=uri.getScheme();
        String app="pinduoduo".equals(scheme)?"com.xunmeng.pinduoduo":
            ("taobao".equals(scheme)||"tbopen".equals(scheme))?"com.taobao.taobao":"com.jingdong.app.mall";
        try{
            startActivity(new android.content.Intent(android.content.Intent.ACTION_VIEW,uri).setPackage(app));
        }catch(android.content.ActivityNotFoundException|SecurityException ex){
            instruction.setText("未安装对应客户端，请继续使用网页。");
        }
    }

    @Override public void onBackPressed(){
        if(web!=null&&web.canGoBack())web.goBack();
        else super.onBackPressed();
    }

    private void restartLogin(){
        if(cleaning)return;
        cleaning=true;
        new ExpressClient(this).disconnect(platform);
        closeBrowser();
        instruction.setText("正在清除当前平台的登录状态…");
        WebSessionCleaner.clear(this,platform,()->{
            if(isFinishing()||isDestroyed())return;
            cleaning=false;
            instruction.setText("请在官方页面登录。");
            openLogin();
        });
    }

    private void closeBrowser(){
        if(web==null)return;
        web.stopLoading();
        browserHost.removeView(web);
        web.destroy();
        web=null;
    }

    private boolean allowed(Uri uri) {
        return uri!=null&&allowedOrigin(orders?"orders":platform,uri.getScheme(),uri.getEncodedAuthority());
    }

    static boolean allowedOrigin(String mode,String scheme,String authority){
        if(!validMode(mode)||!"https".equalsIgnoreCase(scheme)||authority==null)return false;
        try{
            java.net.URI origin=new java.net.URI("https://"+authority);
            String host=origin.getHost();
            if(host==null||!(authority.equalsIgnoreCase(host)||authority.equalsIgnoreCase(host+":443")))return false;
            host=host.toLowerCase(java.util.Locale.ROOT);
            return "orders".equals(mode)?ExpressClient.ordersHost(host):ExpressClient.loginHost(mode,host);
        }catch(java.net.URISyntaxException invalid){return false;}
    }

    private boolean finishIfConnected() {
        if(orders||cleaning||web==null||web.getUrl()==null||!allowed(Uri.parse(web.getUrl())))return false;
        CookieManager cookie=CookieManager.getInstance();
        ExpressClient client=new ExpressClient(this);
        cookie.flush();
        String raw;
        if("taobao".equals(platform))raw=cookie.getCookie(ExpressClient.TAOBAO_API);
        else {
            java.util.StringJoiner merged=new java.util.StringJoiner("; ");
            String[] scopes="pdd".equals(platform)
                ?new String[]{"https://m.pinduoduo.net/",web.getUrl(),"https://mobile.yangkeduo.com/"}
                :new String[]{"https://lop-proxy.jd.com/","https://home.m.jd.com/",
                    "https://m.jd.com/","https://plogin.m.jd.com/",web.getUrl()};
            for(String scope:scopes){
                String value=cookie.getCookie(scope);
                if(value!=null&&!value.isEmpty())merged.add(value);
            }
            raw=merged.toString();
        }
        boolean connected=client.connect(platform,raw);
        if(!connected)return false;
        setResult(RESULT_OK);
        finish();
        return true;
    }

    @Override protected void onResume(){super.onResume();if(!orders)handler.postDelayed(check,650);}
    @Override protected void onPause(){handler.removeCallbacks(check);CookieManager.getInstance().flush();super.onPause();}
    @Override protected void onDestroy(){
        handler.removeCallbacksAndMessages(null);
        closeBrowser();
        super.onDestroy();
    }
}

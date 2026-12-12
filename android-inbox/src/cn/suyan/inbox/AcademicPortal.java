package cn.suyan.inbox;

import android.app.Activity;
import android.app.AlertDialog;
import android.os.Message;
import android.webkit.CookieManager;
import android.webkit.JsResult;
import android.webkit.JsPromptResult;
import android.webkit.WebChromeClient;
import android.widget.EditText;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.SystemClock;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import org.json.JSONObject;
import org.json.JSONTokener;

public final class AcademicPortal extends Activity {
    static final String URL = "https://jwglnew.hunnu.edu.cn/eams/";
    static final String EAMS_HOME_URL=URL+"homeExt.action";
    static final String COURSE_TITLE="同步本学期课表";
    static final String MOBILE_LOGIN = "https://jwglnew.hunnu.edu.cn/app-ws/ws/app-service/oauth-login/sso-index?redirectTo=/&state=oauth2-hunnu-app";
    static final String BORROW_URL = MOBILE_LOGIN.replace("redirectTo=/&","redirectTo=/student/room-borrow-apply&");
    private static final String ELECTRICITY_HOST = "jfsd.hunnu.edu.cn";
    static final String ELECTRICITY_URL = "https://jfsd.hunnu.edu.cn/wx/oauth2/login";
    static final String VENUES_URL = "https://cgyyxt.hunnu.edu.cn/hunnuAuthLogin";
    static final String PORTAL_URL = "https://e.hunnu.edu.cn/";
    static final String ELECTRICITY_DAYS="electricityDays";
    static final String ELECTRICITY_ROOM="electricityRoom";
    static final String MODE = "academicMode";
    static final String DATA = "academicRows";
    private static final String DATA_HOST = "jwglnew.hunnu.edu.cn";
    private WebView browser;
    private TextView instruction;
    private boolean manualMode, mobileCourses, downloading;
    private boolean autoRead,active,capturing,navigatedMobile;
    private Button pendingManualRead;
    private PortalBar bar;
    private String mode, mobileCapture="",lastCandidate="";
    private long stableSince,documentVersion,courseCandidateSince;
    private int autoDelay=450, electricityDays;
    private Button readControl;
    private final java.util.TreeMap<String,Double> usageDays=new java.util.TreeMap<>();
    private volatile Double capturedBalance;
    private final String electricityFlowId=java.util.UUID.randomUUID().toString();
    private String electricityPhase="";
    private int electricityCount;
    private final android.os.Handler handler=new android.os.Handler(android.os.Looper.getMainLooper());
    private final Runnable autoTick=new Runnable(){
        @Override public void run(){
            if(!active||!autoRead||manualMode||isFinishing())return;
            capture(null);
            if(!capturing)scheduleAuto();
        }
    };
    private void scheduleAuto() {
        handler.removeCallbacks(autoTick);
        if(active&&autoRead&&!manualMode&&!isFinishing()&&!isDestroyed())handler.postDelayed(autoTick,autoDelay);
    }
    private String entryUrl;
    private long lastRead = -2000L;
    private WebView popup,previousBrowser;
    private LinearLayout content;
    private WebViewClient portalClient;
    private String mobileAgent;

    private static final String READ_VISIBLE_TABLES =
        "(function(mode){const tables=[], docs=[]; let budget=0;" +
        "function visit(doc,depth){if(!doc||depth>8||docs.length>=24||docs.includes(doc))return;docs.push(doc);" +
        "for(const frame of doc.querySelectorAll('frame,iframe')){try{visit(frame.contentDocument,depth+1)}catch(e){}}}" +
        "visit(document,0);let gpa='',state='unknown',text='';" +
        "for(const doc of docs){if(Array.from(doc.querySelectorAll('input[type=password]')).some(input=>input.getClientRects().length)){state='login';continue;}" +
        "const visibleText=doc.body?.innerText||'';" +
        "if(/学年学期|切换学期|选择学期/.test(visibleText)&&state!=='login')state='choose-term';" +
        "else if(/您好|退出|个人中心/.test(visibleText)&&state==='unknown')state='signed-in';" +
        "if(mode==='electricity'&&text.length<16000)text+=visibleText.slice(0,16000-text.length)+'\\n';" +
        "for(const table of doc.querySelectorAll('table')){if(tables.length>=12||!table.getClientRects().length)continue;" +
        "if(table.closest?.('[hidden],[aria-hidden=true],.ion-page-hidden')||table.querySelector('table'))continue;" +
        "const head=Array.from(table.rows).slice(0,10).map(r=>Array.from(r.cells).map(c=>c.innerText).join(' ')).join(' ');" +
        "if(mode==='grades'?(!/课程|科目/.test(head)||!/成绩|分数|绩点/.test(head)):" +
        "mode==='exams'?(!/课程|科目|考试名称/.test(head)||!/考场|考试时间|开考/.test(head)):" +
        "(!/课程|科目|节次|星期/.test(head)||!/星期|上课时间|周[一二三四五六日]|周次/.test(head)))continue;" +
        "const rows=[],spans=[];for(const row of Array.from(table.rows).slice(0,500)){" +
        "if(budget>130000)break;if(!row.getClientRects().length)continue;" +
        "const cells=[],occupied=new Set();for(let i=0;i<spans.length;i++){const span=spans[i];" +
        "if(span&&span.left>0){cells[i]=span.text;occupied.add(i);span.left--;}}" +
        "let col=0;for(const cell of row.cells){while(occupied.has(col))col++;if(col>=24)break;" +
        "const text=cell.getClientRects().length?(cell.innerText||'').trim().slice(0,600):'';" +
        "const width=Math.min(cell.colSpan,24-col);for(let i=0;i<width;i++){" +
        "cells[col+i]=i&&mode!=='courses'?'':text;if(cell.rowSpan>1)spans[col+i]={left:cell.rowSpan-1,text:cells[col+i]};}col+=width;}" +
        "for(let i=0;i<cells.length;i++)if(cells[i]===undefined)cells[i]='';" +
        "if(cells.some(Boolean)){rows.push(cells);budget+=cells.join('').length+cells.length*5;}}" +
        "if(rows.length>=2)tables.push(rows);}" +
        "if(mode==='grades'&&!gpa){const match=(doc.body?.innerText||'').match(/(?:累计平均绩点|总平均绩点|平均学分绩点|累计绩点|总绩点|平均绩点|GPA)\\s*[:：]?\\s*(\\d{1,2}(?:\\.\\d{1,4})?)(?![\\d.%])/i);" +
        "if(match)gpa=match[1];}}" +
        "if(mode==='courses'&&globalThis.location?.pathname.startsWith('/eams/')&&tables.some(t=>t.some(r=>r.some(c=>/节次/.test(c))&&r.filter(c=>/^星期/.test(c)).length>=5)&&t.some(r=>r.some(c=>/[（(][0-9]+[-,，)）]/.test(c)))))"+
        "return JSON.stringify({tables,gpa,state,source:'hunnu-eams',fullWeeks:true});"+
        "return JSON.stringify((mode==='electricity')?{tables,gpa,state,text}:{tables,gpa,state});})(%s)";

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        String requested = getIntent().getStringExtra(MODE);
        boolean grades = "grades".equals(requested);
        boolean portal = "portal".equals(requested);
        boolean electricity = "electricity".equals(requested);
        boolean venues = "venues".equals(requested);
        boolean exams = "exams".equals(requested);
        boolean borrow="borrow-room".equals(requested);
        mode = grades || portal || electricity || venues || exams || borrow ? requested : "courses";
        boolean academic="courses".equals(mode)||grades||exams;
        boolean supportsAuto=academic||electricity;
        electricityDays=Math.max(1,Math.min(30,getIntent().getIntExtra(ELECTRICITY_DAYS,30)));
        autoRead=supportsAuto&&getPreferences(MODE_PRIVATE).getBoolean("autoRead",true);
        entryUrl = electricity ? ELECTRICITY_URL
            : venues ? VENUES_URL : borrow ? BORROW_URL : academicEntry(mode);
        try(java.io.InputStream stream=getAssets().open("app/local-assets/academic-capture.js");
            java.io.ByteArrayOutputStream data=new java.io.ByteArrayOutputStream()) {
            byte[] buffer=new byte[4096];
            for(int count;(count=stream.read(buffer))!=-1;)data.write(buffer,0,count);
            mobileCapture=data.toString("UTF-8");
        }catch(java.io.IOException ignored){}
        if (entryUrl == null || !schoolPage(Uri.parse(entryUrl))) {
            finish();
            return;
        }
        LinearLayout page = new LinearLayout(this);
        content=page;
        page.setOrientation(LinearLayout.VERTICAL);
        page.setBackgroundColor(Color.WHITE);
        boolean courses="courses".equals(mode);
        String title=courses?COURSE_TITLE:grades?"查询成绩":exams?"查询考试":electricity?"宿舍电费":
            borrow?"借教室申请":venues?"场馆预约":"统一信息门户";
        bar=new PortalBar(this,page,title,!supportsAuto?"完成":courses?"读取课表":"读取当前页",
            view->showOptions(view,supportsAuto));
        instruction=bar.status;
        instruction.setText(borrow?"请在校方页面提交申请。":venues?"预约成功后返回登记提醒。"
            :portal?"登录成功后点击完成。":!autoRead?"自动读取已关闭，请登录后手动读取。"
            :electricity?"登录后自动读取余额与近 "+electricityDays+" 天用量。"
            :courses?"登录手机版教务后点「读本周」，读完点「核对」。":"登录后将打开"+pageName(mode)+"。");
        readControl=bar.primary;
        if(courses)bar.secondary.setOnClickListener(view->capture(bar.secondary));
        readControl.setOnClickListener(view->{
            if(portal)confirmLogin();
            else if(!supportsAuto)finish();
            else capture(readControl);
        });
        browser = new WebView(this);
        mobileAgent = browser.getSettings().getUserAgentString().replace("; wv)",")").replace(" Version/4.0","");
        mobileCourses=courses;
        if(courses)bar.courseMode(true,0);
        configureBrowser(browser,false,mobileAgent);
        portalClient=new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !allowedPortalPage(request.getUrl());
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view,WebResourceRequest request) {
                return blockedPortalRequest(request);
            }
            @Override public void onPageStarted(WebView view,String url,android.graphics.Bitmap icon) {
                // WebView submits POST natively and does not invoke shouldOverrideUrlLoading for it.
                documentVersion++;
                courseCandidateSince=0;
                autoDelay=electricity?220:450;
                electricityPhase="";
                lastCandidate="";
                if (!allowedPortalPage(Uri.parse(url))) view.stopLoading();
                else observeCourses(view,Uri.parse(url));
            }
            @Override public void doUpdateVisitedHistory(WebView view,String url,boolean reload) {
                if(academic&&view==browser)view.post(()-> {
                    if(!isFinishing()&&view==browser&&url.equals(view.getUrl()))navigateMobile(Uri.parse(url));
                });
            }
            @Override public void onPageFinished(WebView view,String url) {
                CookieManager.getInstance().flush();
                Uri uri=Uri.parse(url);
                if(courses&&view==browser&&url.equals(view.getUrl())&&DATA_HOST.equals(uri.getHost())){
                    if(uri.getPath().startsWith("/app-web/")){
                        bar.courseMode(true,0);
                        instruction.setText("切换周次后点「读本周」，读完点「核对」。");
                    }
                }
                observeCourses(view,uri);
                if(academic&&view==browser&&url.equals(view.getUrl()))navigateMobile(uri);
            }
        };
        browser.setWebViewClient(portalClient);
        page.addView(browser,new LinearLayout.LayoutParams(-1,0,1f));
        setContentView(page);
        browser.loadUrl(entryUrl);
    }

    private boolean allowedPortalPage(Uri uri) {
        return schoolPage(uri)&&(!"electricity".equals(mode)||capturedBalance==null||ELECTRICITY_HOST.equals(uri.getHost()));
    }

    private static boolean canReturnToElectricity(WebView view) {
        android.webkit.WebBackForwardList history=view.copyBackForwardList();
        int previous=history.getCurrentIndex()-1;
        if(previous<0)return false;
        Uri uri=Uri.parse(history.getItemAtIndex(previous).getUrl());
        return "https".equals(uri.getScheme())&&ELECTRICITY_HOST.equals(uri.getHost());
    }

    static boolean schoolPage(Uri uri) {
        return uri!=null&&CampusValues.schoolPage(uri.toString());
    }

    private String pageName(String mode) {
        if ("grades".equals(mode)) return "个人成绩";
        if ("exams".equals(mode)) return "考试安排";
        return "个人课表";
    }

    static String academicEntry(String mode){
        return MOBILE_LOGIN;
    }

    static boolean eamsHome(String url){
        if(!EamsDownload.sameOrigin(url))return false;
        return java.net.URI.create(url).getPath().matches("/eams/(homeExt|home|index)\\.action");
    }

    private void showOptions(android.view.View anchor,boolean supportsAuto){
        android.widget.PopupMenu menu=new android.widget.PopupMenu(this,anchor);
        boolean desktop=browser.getSettings().getUseWideViewPort();
        boolean courses="courses".equals(mode);
        menu.getMenu().add(courses?"去浏览器下载课表 Excel":"在浏览器中打开").setOnMenuItemClickListener(item->{openBrowser();return true;});
        menu.getMenu().add(desktop?"切换手机版":"切换桌面版").setOnMenuItemClickListener(item->{
            setViewport(browser.getSettings(),mobileAgent,!desktop);
            browser.reload();
            return true;
        });
        if(supportsAuto)menu.getMenu().add(autoRead?"自动读取：开":"自动读取：关").setOnMenuItemClickListener(item->{
            autoRead=!autoRead;
            getPreferences(MODE_PRIVATE).edit().putBoolean("autoRead",autoRead).apply();
            lastCandidate="";
            handler.removeCallbacks(autoTick);
            autoDelay="electricity".equals(mode)?220:450;
            if(autoRead){manualMode=false;scheduleAuto();}
            else if("electricity".equals(mode))stopElectricityScan();
            else if(courses)stopSemesterScan();
            instruction.setText(autoRead?"已开启自动读取。":"自动读取已关闭，可手动读取。");
            return true;
        });

        if("portal".equals(mode))menu.getMenu().add("统一信息门户").setOnMenuItemClickListener(item->{browser.loadUrl(PORTAL_URL);return true;});
        menu.show();
    }

    private void navigateMobile(Uri uri) {
        if(navigatedMobile||!DATA_HOST.equals(uri.getHost())||!"/app-web/".equals(uri.getPath()))return;
        String route=uri.getFragment();
        if(route==null||!route.matches("/(?:tabs/)?home/?(?:[?].*)?"))return;
        String path="grades".equals(mode)?"new-student-exam-grade":
            "exams".equals(mode)?"student/exam-schedule":"new-course-table";
        navigatedMobile=true;
        if("courses".equals(mode)&&!mobileCapture.isEmpty()) {
            WebView view=browser;
            String location=view.getUrl();
            view.evaluateJavascript(mobileCapture+"(\"courses\",\"observe\")",ignored->{
                if(!isFinishing()&&view==browser&&location!=null&&location.equals(view.getUrl()))
                    browser.loadUrl("https://"+DATA_HOST+"/app-web/#/"+path);
                else navigatedMobile=false;
            });
        }else browser.loadUrl("https://"+DATA_HOST+"/app-web/#/"+path);
    }



    private void observeCourses(WebView view,Uri uri) {
        if("courses".equals(mode)&&!mobileCapture.isEmpty()&&DATA_HOST.equals(uri.getHost())
            &&uri.getPath().startsWith("/app-web/")&&!loginAddress(uri))
            view.evaluateJavascript(mobileCapture+"(\"courses\",\"observe\")",null);
    }

    private static boolean loginAddress(Uri uri) {
        String path=uri.getPath(),route=uri.getFragment();
        String login="(?i).*(?:/(?:login|cas)(?:/|$|[?]|[.])|/oauth2/|/oauth2-login|/sso-index|/sso-login|/wechat-login).*";
        return path==null||path.matches(login)||route!=null&&route.matches(login);
    }

    private void capture(Button control) {
        boolean automatic=control==null,electricity="electricity".equals(mode);
        WebView view=browser;
        String location=view.getUrl();
        Uri uri=location==null?null:Uri.parse(location);
        if(downloading)return;
        if(capturing){
            if(!automatic){
                pendingManualRead=control;
                instruction.setText("正在读取当前页…");
            }
            return;
        }
        if(uri==null||!schoolPage(uri)||!(electricity?ELECTRICITY_HOST:DATA_HOST).equals(uri.getHost())
            ||loginAddress(uri)) {
            if(!automatic)message("请先在校方页面登录并打开需要读取的结果。");
            else autoDelay=Math.min(1200,autoDelay+150);
            return;
        }
        long now=SystemClock.elapsedRealtime();
        if(!automatic&&!mobileCourses&&now-lastRead<900){message("请稍候再读取。");return;}
        if(!automatic){lastRead=now;instruction.setText("正在读取当前页…");}
        capturing=true;
        long version=documentVersion;
        boolean courses="courses".equals(mode);
        if(courses&&mobileCourses&&!uri.getPath().startsWith("/app-web/")){
            if(!automatic)instruction.setText("请先完成登录并打开手机版课表。");
            completeRead();
            return;
        }
        boolean weekly=courses&&uri.getPath().startsWith("/app-web/")&&!automatic;
        if(weekly)manualMode=true;
        String action=weekly?(control==bar.secondary?"read-week":"review-weeks"):"read";
        String mobile=mobileCapture.isEmpty()?"":mobileCapture+"("+JSONObject.quote(mode)+","+JSONObject.quote(action)
            +",{accumulate:true,auto:"+(courses&&automatic&&autoRead)+"})";
        if(electricity&&!mobile.isEmpty()){
            String query=automatic?"auto":"read";
            String parameters="{days:"+electricityDays+",hasBalance:"+(capturedBalance!=null)
                +",room:"+JSONObject.quote(getIntent().getStringExtra(ELECTRICITY_ROOM)==null?"":getIntent().getStringExtra(ELECTRICITY_ROOM))
                +",canReturn:"+canReturnToElectricity(view)+",flowId:"+JSONObject.quote(electricityFlowId)+"}";
            view.evaluateJavascript(mobileCapture+"(\"electricity\","+JSONObject.quote(query)+","+parameters+")",
                raw->finishCapture(view,location,version,control,decodeCapture(raw)));
        }else if(!mobile.isEmpty()&&(uri.getPath().startsWith("/app-web/")||courses&&uri.getPath().startsWith("/eams/"))) {
            view.evaluateJavascript(mobile,raw->{
                JSONObject result=decodeCapture(raw);
                if(weekly||result!=null&&(result.optJSONArray("tables")!=null&&result.optJSONArray("tables").length()>0||"login".equals(result.optString("state"))||courses&&(result.has("autoProgress")||result.optBoolean("canAccumulate")))) {
                    finishCapture(view,location,version,control,result);
                }else captureTables(view,location,version,control);
            });
        }else captureTables(view,location,version,control);
    }

    private void captureTables(WebView view,String location,long version,Button control) {
        if(isFinishing()||isDestroyed()||view!=browser){completeRead();return;}
        view.evaluateJavascript(READ_VISIBLE_TABLES.replace("%s",JSONObject.quote(mode)),raw->
            finishCapture(view,location,version,control,decodeCapture(raw)));
    }

    static JSONObject decodeCapture(String raw) {
        try {
            if(raw==null||raw.length()>3_600_002)return null;
            Object value=new JSONTokener(raw).nextValue();
            if(value instanceof String&&((String)value).getBytes(java.nio.charset.StandardCharsets.UTF_8).length<=600000)
                return new JSONObject((String)value);
        }catch(Exception ignored){}
        return null;
    }

    static boolean semesterComplete(JSONObject captured) {
        return semesterProgress(captured).isEmpty()
            &&(captured.optBoolean("semesterComplete")||captured.optBoolean("fullWeeks"));
    }

    static String semesterProgress(JSONObject captured) {
        JSONObject progress=captured.optJSONObject("autoProgress");
        if(progress==null||!progress.optBoolean("running"))return "";
        int total=Math.max(1,progress.optInt("total",20));
        int week=Math.min(total,Math.max(1,progress.optInt("week",1)));
        return "正在自动读取本学期课表（第 "+week+" / "+total+" 周）…";
    }

    private void completeRead() {
        capturing=false;
        if(pendingManualRead!=null&&!isFinishing()&&!isDestroyed()) {
            Button requested=pendingManualRead;
            pendingManualRead=null;
            lastRead=-2000;
            handler.post(()->{if(active&&!isFinishing()&&!isDestroyed())capture(requested);});
        }
        scheduleAuto();
    }

    private void finishCapture(WebView view,String location,long version,Button control,JSONObject captured) {
        try {
            boolean automatic=control==null;
            if(downloading||isFinishing()||isDestroyed()||automatic&&(!autoRead||!active||manualMode||pendingManualRead!=null)||view!=browser
                ||version!=documentVersion||!location.equals(view.getUrl()))return;
            if(captured==null||"login".equals(captured.optString("state"))) {
                lastCandidate="";
                autoDelay=Math.min(1200,autoDelay+150);
                if(!automatic)instruction.setText("请先完成学校登录并打开结果页。");
                return;
            }
            if("electricity".equals(mode)) {
                acceptElectricity(captured,automatic);
                return;
            }
            boolean courses="courses".equals(mode);
            if(courses&&"week-added".equals(captured.optString("state"))){
                org.json.JSONArray weeks=captured.getJSONArray("collectedWeeks");
                bar.courseMode(true,weeks.length());
                instruction.setText("已读取第 "+weeks.join("、")+" 周（共 "+captured.optInt("rowCount")+" 条）· 切到下一周后点「读本周」，读完点「核对」");
                Toast.makeText(this,"已读取第 "+captured.optInt("addedWeek")+" 周",Toast.LENGTH_SHORT).show();
                return;
            }
            if(courses&&"week-missing".equals(captured.optString("state"))){
                instruction.setText("请等本周课表加载完成，再点「读本周」。");
                return;
            }
            String progress=courses?semesterProgress(captured):"";
            if(automatic&&!progress.isEmpty()){
                instruction.setText(progress);
                autoDelay=300;
                return;
            }
            boolean fullSemester=courses&&semesterComplete(captured);
            if(automatic&&fullSemester){
                if("hunnu-eams".equals(captured.optString("source"))&&!stable(location,captured))return;
                deliver(captured);
                finish();
                return;
            }
            if(automatic&&courses&&mobileCourses&&captured.optBoolean("manualWeeks")){
                manualMode=true;
                instruction.setText("未读齐本学期，请逐周点「读本周」，读完点「核对」。");
                return;
            }
            org.json.JSONArray tables=captured.optJSONArray("tables");
            if((tables==null||tables.length()==0)&&captured.optString("text").isEmpty()) {
                lastCandidate="";
                autoDelay=Math.min(1200,autoDelay+150);
                if(!automatic)instruction.setText("当前页未识别到数据，请选好学期并打开"+pageName(mode)+"。");
                return;
            }
            // Ignore empty timetable shells while the desktop page is still loading.
            if(automatic&&courses&&Uri.parse(location).getPath().startsWith("/eams/"))return;
            if(automatic&&!hasAcademicEntries(tables)){lastCandidate="";return;}
            if(automatic&&courses&&captured.optBoolean("canAccumulate")){
                long now=SystemClock.elapsedRealtime();
                if(courseCandidateSince==0)courseCandidateSince=now;
                if(now-courseCandidateSince>=2000){
                    instruction.setText("正在准备读取本学期课表…");
                }
                autoDelay=450;
                return;
            }
            if(automatic&&!stable(location,captured))return;
            if(courses&&!progress.isEmpty()){captured.put("fullWeeks",false);captured.put("semesterComplete",false);}
            if(automatic)message("已读取"+pageName(mode)+"，请在栖麓核对。");
            if(courses&&captured.optString("source").isEmpty())captured.put("source","visible");
            deliver(captured);
            finish();
        }catch(Exception invalid){
            if(control!=null)message("暂时无法读取这一页，可下载或复制表格后导入。");
        }finally {
            completeRead();
        }
    }

    static boolean hasAcademicEntries(org.json.JSONArray tables) {
        if(tables==null)return false;
        for(int i=0;i<tables.length();i++){
            org.json.JSONArray rows=tables.optJSONArray(i);
            if(rows==null)continue;
            for(int j=1;j<rows.length();j++){
                org.json.JSONArray row=rows.optJSONArray(j);
                if(row==null)continue;
                int values=0;
                for(int k=0;k<row.length();k++)if(!row.optString(k).trim().isEmpty())values++;
                if(values>=2&&!row.toString().matches(".*(?:暂无(?:数据|成绩|课程)|没有查询到).*"))return true;
            }
        }
        return false;
    }

    private boolean stable(String location,JSONObject reading) {
        String key=location+"\n"+reading;
        long now=SystemClock.elapsedRealtime();
        if(!key.equals(lastCandidate)){lastCandidate=key;stableSince=now;autoDelay=450;return false;}
        autoDelay=Math.min(1200,autoDelay+150);
        return now-stableSince>=900;
    }

    // Activity results cross Binder. Keep the workbook in-process until MainActivity consumes it.
    private static String workbookToken, pendingWorkbook;
    static String takeRows(Intent intent){
        String token=intent.getStringExtra("workbookToken");
        if(token==null)return intent.getStringExtra(DATA);
        if(!token.equals(workbookToken))return "{}";
        String result=pendingWorkbook;
        pendingWorkbook=workbookToken=null;
        return result;
    }

    private void deliver(JSONObject reading) {
        handler.removeCallbacks(autoTick);
        Intent result=new Intent().putExtra(MODE,mode);
        if(reading.has("workbookBase64")){
            workbookToken=java.util.UUID.randomUUID().toString();
            pendingWorkbook=reading.toString();
            result.putExtra("workbookToken",workbookToken);
        }else result.putExtra(DATA,reading.toString());
        setResult(RESULT_OK,result);
    }

    private void stopSemesterScan() {
        if(browser!=null&&!mobileCapture.isEmpty()&&DATA_HOST.equals(Uri.parse(browser.getUrl()==null?"":browser.getUrl()).getHost()))
            browser.evaluateJavascript(mobileCapture+"(\"courses\",\"cancel\")",null);
    }

    private void stopElectricityScan() {
        if(browser!=null&&!mobileCapture.isEmpty())
            browser.evaluateJavascript(mobileCapture+"(\"electricity\",\"stop\")",null);
    }

    private void acceptElectricity(JSONObject captured,boolean automatic) throws org.json.JSONException {
        JSONObject reading=electricityReading(captured.optString("text"));
        boolean firstBalance=capturedBalance==null&&reading.has("amount");
        if(captured.has("balanceYuan")){
            firstBalance=capturedBalance==null;
            capturedBalance=captured.getDouble("balanceYuan");
        }else if(reading.has("amount")&&capturedBalance==null)capturedBalance=reading.getDouble("amount");
        String phase=captured.optString("phase");
        if(!automatic||"scroll".equals(phase)||"complete".equals(phase)){
            mergeElectricityUsage(usageDays,reading.optJSONArray("dailyUsage"),automatic?electricityDays:0);
            mergeElectricityUsage(usageDays,captured.optJSONArray("dailyUsage"),automatic?electricityDays:0);
        }
        if(!automatic||"complete".equals(phase)){
            if(capturedBalance==null&&usageDays.isEmpty()){
                instruction.setText("请打开显示余额或每日用量的电费页面。");
                if(automatic)autoDelay=1200;
                return;
            }
            JSONObject merged=new JSONObject();
            if(capturedBalance!=null)merged.put("amount",capturedBalance);
            if(!usageDays.isEmpty())merged.put("dailyUsage",usageJson(usageDays));
            stopElectricityScan();
            deliver(merged);
            if(automatic)message("已读取"+(capturedBalance!=null?"电费余额":"")+(usageDays.isEmpty()?"":(capturedBalance!=null?"及":"")+usageDays.size()+" 天用量")+"。");
            finish();
            return;
        }
        autoDelay=nextElectricityDelay(autoDelay,firstBalance,phase,
            !phase.equals(electricityPhase)||electricityCount!=usageDays.size());
        electricityPhase=phase;
        electricityCount=usageDays.size();
        if("scroll".equals(phase))instruction.setText("正在滚动读取完整用量列表（已读 "+usageDays.size()+" 天）…");
        else if("usage".equals(phase)||"querying".equals(phase))instruction.setText((capturedBalance==null?"":"已读取余额。")+"正在读取近 "+electricityDays+" 天用量…");
        else instruction.setText("正在自动读取电费余额…");
    }

    static int nextElectricityDelay(int previous,boolean firstBalance,String phase,boolean progress) {
        return firstBalance||progress||"scroll".equals(phase)||"querying".equals(phase)
            ?220:Math.min(1200,previous+150);
    }

    static void mergeElectricityUsage(java.util.Map<String,Double> target,org.json.JSONArray rows,int days) {
        if(rows==null)return;
        java.time.LocalDate end=java.time.LocalDate.now(java.time.ZoneId.of("Asia/Shanghai"));
        java.time.LocalDate start=end.minusDays(Math.max(0,days-1));
        for(int i=0;i<rows.length()&&i<400;i++){
            JSONObject row=rows.optJSONObject(i);
            if(row==null)continue;
            try {
                java.time.LocalDate date=java.time.LocalDate.parse(row.optString("date"));
                double amount=row.optDouble("amount",Double.NaN);
                if(Double.isFinite(amount)&&amount>=0&&(days==0||!date.isBefore(start)&&!date.isAfter(end)))
                    target.put(date.toString(),amount);
            }catch(java.time.format.DateTimeParseException ignored){}
        }
    }

    private static org.json.JSONArray usageJson(java.util.Map<String,Double> days) throws org.json.JSONException {
        org.json.JSONArray rows=new org.json.JSONArray();
        for(java.util.Map.Entry<String,Double> value:days.entrySet())
            rows.put(new JSONObject().put("date",value.getKey()).put("amount",value.getValue()));
        return rows;
    }

    static JSONObject electricityReading(String text) throws org.json.JSONException {
        JSONObject reading = new JSONObject();
        Double units=CampusValues.electricityUnits(text), amount=CampusValues.electricityAmount(text),total=CampusValues.electricityTotal(text);
        if(units!=null) reading.put("units",units);
        if(amount!=null) reading.put("amount",amount);
        if(total!=null) reading.put("totalUsage",total);
        java.util.Map<String,Double> days=CampusValues.electricityUsage(text);
        if(!days.isEmpty())reading.put("dailyUsage",usageJson(days));
        return reading;
    }

    @Override protected void onResume() {
        super.onResume();
        active=true;
        if(autoRead){autoDelay="electricity".equals(mode)?220:450;scheduleAuto();}
    }

    @Override protected void onPause() {
        active=false;
        if("electricity".equals(mode)&&!isFinishing())stopElectricityScan();
        if("courses".equals(mode)&&!isFinishing())stopSemesterScan();
        lastCandidate="";
        handler.removeCallbacks(autoTick);
        super.onPause();
    }

    private void configureBrowser(WebView view,boolean desktop,String mobileAgent) {
        WebSettings settings=view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        settings.setSupportMultipleWindows(true);
        settings.setJavaScriptCanOpenWindowsAutomatically(true);
        settings.setBuiltInZoomControls(true);
        settings.setDisplayZoomControls(false);
        CookieManager cookies=CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        cookies.setAcceptThirdPartyCookies(view,true);
        setViewport(settings,mobileAgent,desktop);
        view.setWebChromeClient(chromeClient());
        if("courses".equals(mode))view.setDownloadListener((url,ua,disposition,mime,size)->{
            if(downloading)return;
            if(!EamsDownload.excel(url,disposition,mime)||size>EamsDownload.MAX){
                message("仅支持教务系统导出的 5 MB 以内 Excel 课表。");
                return;
            }
            downloading=true;
            instruction.setText("正在下载教务课表…");
            String cookieHeader=CookieManager.getInstance().getCookie(url);
            String agent=view.getSettings().getUserAgentString();
            new Thread(()->{
                try{
                    byte[] bytes=EamsDownload.read(url,cookieHeader,agent);
                    JSONObject result=new JSONObject().put("source","eams-download")
                        .put("filename",bytes[0]==0x50?"课表.xlsx":"课表.xls")
                        .put("workbookBase64",android.util.Base64.encodeToString(bytes,android.util.Base64.NO_WRAP));
                    handler.post(()->{
                        if(isFinishing()||isDestroyed())return;
                        deliver(result);
                        finish();
                    });
                }catch(Exception failure){
                    handler.post(()->{
                        if(isFinishing()||isDestroyed())return;
                        downloading=false;
                        instruction.setText("下载失败，请确认登录后重新导出。");
                        message("未能下载 Excel 课表，请重新登录或手动导入。");
                        scheduleAuto();
                    });
                }
            },"EamsDownload").start();
        });
    }

    private WebResourceResponse blockedPortalRequest(WebResourceRequest request) {
        if(!request.isForMainFrame()||allowedPortalPage(request.getUrl()))return null;
        return new WebResourceResponse("text/plain","UTF-8",403,"Blocked",java.util.Collections.emptyMap(),
            new java.io.ByteArrayInputStream(new byte[0]));
    }

    private void setViewport(WebSettings settings,String mobileAgent,boolean desktop) {
        settings.setUseWideViewPort(desktop);
        settings.setLoadWithOverviewMode(desktop);
        String chrome = mobileAgent.replaceFirst("^.*?(Chrome/[0-9.]+).*$","$1");
        settings.setUserAgentString(desktop
            ? "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) " + chrome + " Safari/537.36"
            : mobileAgent);
    }

    private void confirmLogin() {
        String current = browser.getUrl();
        if (current == null || !schoolPage(Uri.parse(current))) return;
        browser.evaluateJavascript("!Array.from(document.querySelectorAll('input[type=password]')).some(input=>input.getClientRects().length)", result -> {
            if (!current.equals(browser.getUrl()) || !"true".equals(result) || "login.hunnu.edu.cn".equals(Uri.parse(current).getHost())) {
                message("请先登录，再确认返回。");
                return;
            }
            CookieManager.getInstance().flush();
            setResult(RESULT_OK,new Intent().putExtra(MODE,"portal").putExtra(DATA,"{}"));
            finish();
        });
    }

    private WebChromeClient chromeClient() {
        return new WebChromeClient() {
            @Override public boolean onJsAlert(WebView view,String url,String text,JsResult result) {
                if (!schoolPage(Uri.parse(url))) { result.cancel(); return true; }
                new AlertDialog.Builder(AcademicPortal.this).setMessage(text)
                    .setPositiveButton("确定",(dialog,which) -> result.confirm())
                    .setOnCancelListener(dialog -> result.cancel()).show();
                return true;
            }
            @Override public boolean onJsConfirm(WebView view,String url,String text,JsResult result) {
                if (!schoolPage(Uri.parse(url))) { result.cancel(); return true; }
                new AlertDialog.Builder(AcademicPortal.this).setMessage(text)
                    .setPositiveButton("确定",(dialog,which) -> result.confirm())
                    .setNegativeButton("取消",(dialog,which) -> result.cancel())
                    .setOnCancelListener(dialog -> result.cancel()).show();
                return true;
            }
            @Override public boolean onJsPrompt(WebView view,String url,String text,String initial,JsPromptResult result) {
                if (!schoolPage(Uri.parse(url))) { result.cancel(); return true; }
                EditText field = new EditText(AcademicPortal.this);
                field.setText(initial);
                new AlertDialog.Builder(AcademicPortal.this).setMessage(text).setView(field)
                    .setPositiveButton("确定",(dialog,which) -> result.confirm(field.getText().toString()))
                    .setNegativeButton("取消",(dialog,which) -> result.cancel())
                    .setOnCancelListener(dialog -> result.cancel()).show();
                return true;
            }
            @Override public boolean onCreateWindow(WebView view,boolean dialog,boolean gesture,Message resultMsg) {
                if (popup != null || !(resultMsg.obj instanceof WebView.WebViewTransport)) return false;
                popup = new WebView(AcademicPortal.this);
                configureBrowser(popup,browser.getSettings().getUseWideViewPort(),mobileAgent);
                popup.setWebViewClient(new WebViewClient() {
                    @Override public boolean shouldOverrideUrlLoading(WebView child,WebResourceRequest request) {
                        Uri target = request.getUrl();
                        if ("about:blank".equals(target.toString())) return false;
                        if (!allowedPortalPage(target)) {disposePopup(child);return true;}
                        if (!"GET".equals(request.getMethod())) {promotePopup(child);return false;}
                        disposePopup(child);
                        browser.loadUrl(target.toString());
                        return true;
                    }
                    @Override public WebResourceResponse shouldInterceptRequest(WebView child,WebResourceRequest request) {
                        return blockedPortalRequest(request);
                    }
                    @Override public void onPageStarted(WebView child,String url,android.graphics.Bitmap icon) {
                        if ("about:blank".equals(url)) return;
                        if (allowedPortalPage(Uri.parse(url))) promotePopup(child);
                        else disposePopup(child);
                    }
                });
                ((WebView.WebViewTransport)resultMsg.obj).setWebView(popup);
                resultMsg.sendToTarget();
                WebView child = popup;
                browser.postDelayed(() -> { if (popup == child) disposePopup(child); },10000);
                return true;
            }
        };
    }

    private void promotePopup(WebView child) {
        if (popup!=child) return;
        popup=null;
        content.removeView(browser);
        if(previousBrowser!=null) previousBrowser.destroy();
        previousBrowser=browser;
        browser=child;
        child.setWebViewClient(portalClient);
        content.addView(child,new LinearLayout.LayoutParams(-1,0,1f));
    }

    private void disposePopup(WebView child) {
        child.stopLoading();
        browser.post(() -> {
            if (popup == child) { popup = null; child.destroy(); }
        });
    }

    private int dp(int value) { return Math.round(value*getResources().getDisplayMetrics().density); }
    private void message(String value) { Toast.makeText(this,value,Toast.LENGTH_LONG).show(); }
    private void openBrowser() {
        try { startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse("courses".equals(mode)?EAMS_HOME_URL:entryUrl))); }
        catch(ActivityNotFoundException failure) { message("手机上没有可用的浏览器。"); }
    }

    @Override public void onBackPressed() {
        if (previousBrowser!=null) {
            content.removeView(browser);
            browser.destroy();
            browser=previousBrowser;
            previousBrowser=null;
            content.addView(browser,new LinearLayout.LayoutParams(-1,0,1f));
        } else if(browser!=null && browser.canGoBack()) browser.goBack();
        else super.onBackPressed();
    }

    @Override protected void onDestroy() {
        if (popup != null) { popup.destroy(); popup = null; }
        if (previousBrowser != null) { previousBrowser.destroy(); previousBrowser=null; }
        if (browser != null) {
            browser.stopLoading();
            browser.destroy();
        }
        super.onDestroy();
    }
}

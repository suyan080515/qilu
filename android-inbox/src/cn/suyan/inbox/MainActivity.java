package cn.suyan.inbox;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.*;
import android.provider.OpenableColumns;
import android.provider.Telephony;
import android.provider.Settings;
import android.text.InputType;
import android.util.Base64;
import android.view.WindowManager;
import android.webkit.*;
import android.widget.Button;
import android.widget.RadioButton;
import android.widget.RadioGroup;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.Toast;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.*;
import java.util.*;
import java.util.concurrent.*;

public final class MainActivity extends Activity {
    static final String OPEN_CHAT="cn.suyan.inbox.OPEN_CHAT";
    private static final String HOST="inbox.suyan.local";
    private static final String WEB="https://"+HOST+"/";
    private static final String DOCX="application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    private static final String DOC="application/msword";
    private static final String CSP="default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; worker-src 'self' blob:; connect-src 'self' data: blob:; frame-src 'none'; object-src 'none'; base-uri 'none'";
    private static final Set<String> ASSETS=new HashSet<>(Arrays.asList(
        "index.html","local-assets/intake-parser.js","local-assets/intake-files.js","local-assets/assistant-core.js","local-assets/assistant-skills.js",
        "local-assets/schedule.js","local-assets/schedule.css","local-assets/ledger.js","local-assets/ledger.css","local-assets/payment-import.js","local-assets/academic.js","local-assets/school-tools.js","local-assets/ocr-data.js","local-assets/tesseract.min.js",
        "local-assets/campus-study.js","local-assets/study-progress.js","local-assets/campus-life.js","local-assets/campus-life.css","local-assets/jsqr.js","local-assets/qrcode.js","local-assets/qilu-mark.png","local-assets/xlsx.full.min.js","local-assets/suyan-avatar.png","local-assets/suyan-spritesheet.webp"));
    private Uri cameraOutput;
    static String pickupPackage(String target){return "dewu_pending".equals(target)?"com.shizhuang.duapp":"";}
    private static final int PICK=22, NOTIFICATIONS=24, ACADEMIC=28, BACKUP=29, SMS_PERMISSION=30, EXPRESS_AUTH=32;
    private final ExecutorService workers=Executors.newFixedThreadPool(3);
    private final ExecutorService alarmWorker=Executors.newSingleThreadExecutor();
    private WebView web;
    private AssistantConnection assistant;
    private UJingClient laundry;
    private AppUpdater updater;
    private final HunnuClient schoolClient=new HunnuClient();
    private final Handler locationTimer=new Handler(Looper.getMainLooper());
    private LocationListener laundryLocation;
    private boolean locationPermissionPending;
    private static final int LOCATION_PERMISSION=33;
    private final java.util.concurrent.atomic.AtomicBoolean smsRunning = new java.util.concurrent.atomic.AtomicBoolean();
    private boolean smsPermissionRequested;
    private ValueCallback<Uri[]> chooser;
    private Intent waitingIntent;
    private Intent waitingAcademic;
    private String waitingOrders;
    private String pendingBackup;
    private boolean pageReady,active,exactPreviouslyAllowed,askOverlay;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        assistant=new AssistantConnection(this);
        laundry=new UJingClient(this);
        updater=AppUpdater.get(this);
        waitingIntent=getIntent();
        exactPreviouslyAllowed=AlarmScheduler.allowed(this);
        AlarmRing.channels(this);
        web=new WebView(this);
        web.setBackgroundColor(0xfff5f7f4);
        WebSettings settings=web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.addJavascriptInterface(new NativeBridge(),"AndroidInbox");
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest request){return !own(request.getUrl());}
            @Override public WebResourceResponse shouldInterceptRequest(WebView view,WebResourceRequest request){
                Uri uri=request.getUrl();
                if("blob".equals(uri.getScheme())||"data".equals(uri.getScheme()))return null;
                if(!own(uri))return blocked();
                String path=uri.getPath();
                String file=path==null||path.equals("/")?"index.html":path.substring(1);
                String sourcePrefix="事项收件箱-离线识别/";
                if(file.startsWith(sourcePrefix)) file="local-assets/"+file.substring(sourcePrefix.length());
                if(!ASSETS.contains(file))return blocked();
                String mime=file.endsWith(".html")?"text/html":file.endsWith(".js")?"text/javascript":file.endsWith(".css")?"text/css":file.endsWith(".webp")?"image/webp":"image/png";
                try{
                    Map<String,String> headers=new HashMap<>();
                    headers.put("Content-Security-Policy",CSP);headers.put("X-Content-Type-Options","nosniff");
                    return new WebResourceResponse(mime,mime.startsWith("text/")?"utf-8":null,200,"OK",headers,getAssets().open("app/"+file));
                }catch(IOException failure){return blocked();}
            }
            @Override public void onPageFinished(WebView view,String url) {
                if(!url.startsWith(WEB))return;
                pageReady=true;
                deliverWaitingIntent();
                deliverAcademic();
                deliverOrders();
            }
        });
        web.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onShowFileChooser(WebView view,ValueCallback<Uri[]> callback,FileChooserParams params){
                if(chooser!=null)chooser.onReceiveValue(null);
                clearScanPhoto(false);
                chooser=callback;
                Intent picker=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE);
                String[] accepted=params.getAcceptTypes();
                String types=String.join(",", accepted).toLowerCase(Locale.ROOT);
                boolean images=types.contains("image/");
                boolean word=types.contains(".doc")||types.contains(DOCX)||types.contains(DOC);
                boolean tables=types.contains("xlsx")||types.contains("csv")||types.contains("tsv")||types.contains("spreadsheetml");
                boolean imagesOnly=images&&!word&&!tables;
                picker.setType(imagesOnly?"image/*":"*/*");
                if(!imagesOnly) {
                    List<String> filters=new ArrayList<>();
                    if(images) filters.add("image/*");
                    if(word) Collections.addAll(filters,DOCX,DOC);
                    if(tables||(!images&&!word)) Collections.addAll(filters,
                        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","application/vnd.ms-excel","text/csv","text/comma-separated-values","text/tab-separated-values","text/plain");
                    if(types.contains("json")) filters.add("application/json");
                    filters.add("application/octet-stream");
                    picker.putExtra(Intent.EXTRA_MIME_TYPES,filters.toArray(new String[0]));
                }
                picker.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                Intent choice=picker;
                if(imagesOnly) {
                    cameraOutput=Uri.parse("content://"+getPackageName()+".photo/"+java.util.UUID.randomUUID()+".jpg");
                    Intent camera=new Intent(android.provider.MediaStore.ACTION_IMAGE_CAPTURE)
                        .putExtra(android.provider.MediaStore.EXTRA_OUTPUT,cameraOutput)
                        .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION|Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    camera.setClipData(android.content.ClipData.newRawUri("拍摄照片",cameraOutput));
                    for(android.content.pm.ResolveInfo resolveInfo:getPackageManager().queryIntentActivities(camera,0)) {
                        if(resolveInfo.activityInfo==null)continue;
                        try {
                            grantUriPermission(resolveInfo.activityInfo.packageName,cameraOutput,
                                Intent.FLAG_GRANT_WRITE_URI_PERMISSION|Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        } catch(SecurityException ignored) { /* The chooser can still forward its grant. */ }
                    }
                    choice=Intent.createChooser(picker,"拍照或从相册选图")
                        .putExtra(Intent.EXTRA_INITIAL_INTENTS,new Intent[]{camera});
                }
                try {startActivityForResult(choice,PICK);return true;}
                catch(ActivityNotFoundException | SecurityException failure){
                    clearScanPhoto(true);
                    chooser.onReceiveValue(null);
                    chooser=null;
                    return true;
                }
            }
        });
        setContentView(web);
        web.loadUrl(WEB);
    }

    private void clearScanPhoto(boolean deleteFile) {
        if(cameraOutput==null)return;
        revokeUriPermission(cameraOutput,Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
        if(deleteFile)ScanPhotoProvider.photo(this,cameraOutput).delete();
        cameraOutput=null;
    }

    private boolean locationAllowed() {
        return checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION)==PackageManager.PERMISSION_GRANTED
            ||checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)==PackageManager.PERMISSION_GRANTED;
    }

    private void locationResult(Location position) {
        if(position==null) {
            script("window.__nativeLaundryLocation && window.__nativeLaundryLocation(null)");
            return;
        }
        script("window.__nativeLaundryLocation && window.__nativeLaundryLocation(["+
            position.getLatitude()+","+position.getLongitude()+"])");
    }

    private void locateLaundry() {
        LocationManager manager=getSystemService(LocationManager.class);
        if(manager==null||!locationAllowed()) {locationResult(null);return;}
        if(laundryLocation!=null) return;
        Location last=null;
        List<String> providers=new ArrayList<>();
        for(String provider:Arrays.asList(LocationManager.GPS_PROVIDER,LocationManager.NETWORK_PROVIDER)) {
            try {
                Location cached=manager.getLastKnownLocation(provider);
                if(cached!=null&&SystemClock.elapsedRealtimeNanos()-cached.getElapsedRealtimeNanos()<600_000_000_000L
                    &&(last==null||cached.getElapsedRealtimeNanos()>last.getElapsedRealtimeNanos())) last=cached;
                if(manager.isProviderEnabled(provider)) providers.add(provider);
            } catch(RuntimeException ignored) { }
        }
        final Location fallback=last;
        LocationListener listener=new LocationListener() {
            @Override public void onLocationChanged(Location position) {
                if (laundryLocation!=this) return;
                laundryLocation=null;
                manager.removeUpdates(this);
                locationTimer.removeCallbacksAndMessages(null);
                locationResult(position);
            }
            @Override public void onStatusChanged(String provider,int status,Bundle extras) { }
            @Override public void onProviderEnabled(String provider) { }
            @Override public void onProviderDisabled(String provider) { }
        };
        laundryLocation=listener;
        boolean started=false;
        for(String provider:providers) {
            try {
                manager.requestSingleUpdate(provider,listener,Looper.getMainLooper());
                started=true;
            } catch(RuntimeException ignored) { }
        }
        if(!started) {laundryLocation=null;locationResult(fallback);return;}
        locationTimer.postDelayed(()->{
            if(laundryLocation!=listener) return;
            laundryLocation=null;
            manager.removeUpdates(listener);
            locationResult(fallback);
        },8000L);
    }

    private SharedPreferences campusPrefs() {return getSharedPreferences("campus_services",MODE_PRIVATE);}

    @Override public void onRequestPermissionsResult(int request,String[] permissions,int[] grants) {
        super.onRequestPermissionsResult(request,permissions,grants);
        if(request==LOCATION_PERMISSION) {
            locationPermissionPending=false;
            locateLaundry();
            return;
        }
        if(request!=SMS_PERMISSION) return;
        smsPermissionRequested=false;
        if(checkSelfPermission(Manifest.permission.READ_SMS)==PackageManager.PERMISSION_GRANTED) scanParcelSms();
        else deliverSms(new JSONArray(),false);
    }

    private void deliverSms(JSONArray result,boolean granted) {
        script("window.__nativeSmsMessages && window.__nativeSmsMessages("+quote(result.toString())+","+granted+")");
    }

    private void scanParcelSms() {
        if(workers.isShutdown()||!smsRunning.compareAndSet(false,true)) return;
        workers.execute(()->{
            JSONArray result=new JSONArray();
            try {
                long after=System.currentTimeMillis()-7L*24*60*60*1000;
                try(Cursor rows=getContentResolver().query(Telephony.Sms.Inbox.CONTENT_URI,
                    new String[]{Telephony.Sms.BODY},
                    "date >= ? AND (body LIKE ? OR body LIKE ? OR body LIKE ? OR body LIKE ? OR body LIKE ? OR body LIKE ? OR body LIKE ? OR body LIKE ? OR body LIKE ? OR body LIKE ? OR body LIKE ?)",
                    new String[]{Long.toString(after),"%取件码%","%提货码%","%出库码%","%取货码%","%凭%码%","%快递%","%包裹%","%驿站%","%运单号%","%凭%尾号%","%驿小哥%"},"date DESC")) {
                    while(rows!=null&&rows.moveToNext()&&result.length()<500) {
                        String message=rows.getString(0);
                        if(message!=null&&message.length()<=2000) result.put(message);
                    }
                }
                deliverSms(result,true);
            } catch(RuntimeException denied) {
                deliverSms(new JSONArray(),false);
            } finally {
                smsRunning.set(false);
            }
        });
    }

    private boolean openApp(String pkg,String address) {
        Intent intent=address==null?getPackageManager().getLaunchIntentForPackage(pkg):
            new Intent(Intent.ACTION_VIEW,Uri.parse(address)).setPackage(pkg);
        if(intent==null) return false;
        try {startActivity(intent);return true;}
        catch(ActivityNotFoundException|SecurityException failure) {return false;}
    }

    private void openPickup(String target) {
        String taobaoPage="https://pages-fast.m.taobao.com/wow/z/uniapp/1011717/last-mile-fe/end-collect-platform/identity-code?x-ssr=true";
        String taobaoLink="://m.taobao.com/tbopen/index.html?h5Url="+Uri.encode(taobaoPage);
        String taobaoPending="https://pages-fast.m.taobao.com/wow/z/uniapp/1100333/last-mile-fe/m-end-school-tab/home";
        String taobaoPendingLink="://m.taobao.com/tbopen/index.html?h5Url="+Uri.encode(taobaoPending);
        String pdd="pinduoduo://com.xunmeng.pinduoduo/mdkd/package";
        String fallback;
        switch(target) {
            case "taobao_code":
                if(openApp("com.taobao.taobao","taobao"+taobaoLink)||openApp("com.taobao.taobao","tbopen"+taobaoLink)) return;
                fallback=taobaoPage;break;
            case "taobao_pending":
                if(openApp("com.taobao.taobao","taobao"+taobaoPendingLink)||openApp("com.taobao.taobao","tbopen"+taobaoPendingLink)) return;
                fallback=taobaoPending;break;
            case "pdd_code":
                if(openApp("com.xunmeng.pinduoduo",pdd+"?tab=ID_CODE&entry_source=11")) return;
                notice("请安装或更新拼多多 App 后亮码。");return;
            case "pdd_pending":
                if(!openApp("com.xunmeng.pinduoduo",pdd))notice("请安装或更新拼多多 App 后查件。");
                return;
            case "cainiao_code":
                if(openApp("com.cainiao.wireless","cainiao://desktop/station_code")||openApp("com.cainiao.wireless",null)) return;
                fallback="https://market.m.taobao.com/app/cn-yz/multi-activity/authCode.html?bizEntry=ALIPAY_GUOGUO";break;
            case "dewu_pending":
                if(!openApp(pickupPackage(target),null))notice("未找到得物客户端。");
                return;
            case "douyin_pending":
                if(openApp("com.ss.android.ugc.aweme","snssdk1128://ec/order/list")||openApp("com.ss.android.ugc.aweme",null))return;
                notice("未找到抖音客户端。");return;
            case "cainiao_pending":
                if(openApp("com.cainiao.wireless","cainiao://desktop/web?url=https%3A%2F%2Fm.cainiao.com%2F")||openApp("com.cainiao.wireless",null))return;
                fallback="https://m.cainiao.com/";break;
            case "jd_code":
            case "jd_pending":
                if(openApp("com.jingdong.app.mall","openjd://virtual?params=%7B%22category%22%3A%22jump%22%2C%22des%22%3A%22orderlist%22%7D")) return;
                fallback="https://order.jd.com/center/list.action";break;
            default: return;
        }
        try {startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(fallback)));}
        catch(ActivityNotFoundException failure) {notice("没有可用的客户端或浏览器。");}
    }

    private void notifyAvailableLaundry(String name) {
        if(Build.VERSION.SDK_INT>=33&&checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED) return;
        NotificationManager manager=getSystemService(NotificationManager.class);
        if(manager==null) return;
        manager.createNotificationChannel(new NotificationChannel("laundry_available","洗衣机空位",NotificationManager.IMPORTANCE_DEFAULT));
        PendingIntent launch=PendingIntent.getActivity(this,31,new Intent(this,MainActivity.class),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
        manager.notify(31,new Notification.Builder(this,"laundry_available").setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle("洗衣房有空位").setContentText(name+"有空闲洗衣机。").setContentIntent(launch).setAutoCancel(true).build());
    }

    private static boolean own(Uri uri){return "https".equals(uri.getScheme())&&HOST.equals(uri.getHost())&&uri.getPort()==-1;}
    private static WebResourceResponse blocked(){return new WebResourceResponse("text/plain","utf-8",403,"Blocked",Collections.emptyMap(),new ByteArrayInputStream(new byte[0]));}
    @Override protected void onStart(){super.onStart();active=true;PetOverlay.activityVisible(true);}
    @Override protected void onResume(){
        super.onResume();
        if(exactPreviouslyAllowed!=AlarmScheduler.allowed(this)){
            exactPreviouslyAllowed=AlarmScheduler.allowed(this);
            if(exactPreviouslyAllowed) AlarmScheduler.restore(this);
        }
        if(askOverlay){askOverlay=false;if(Settings.canDrawOverlays(this)) PetOverlay.wanted(this,true);}
        if(PetOverlay.wanted(this)&&Settings.canDrawOverlays(this)) try{PetOverlay.start(this);}catch(IllegalStateException ignored){}
        if(pageReady) script("window.__refreshNativeInbox && window.__refreshNativeInbox()");
    }
    @Override protected void onStop(){active=false;PetOverlay.activityVisible(false);super.onStop();}
    @Override protected void onNewIntent(Intent intent){super.onNewIntent(intent);setIntent(intent);waitingIntent=intent;deliverWaitingIntent();}
    @Override protected void onActivityResult(int request,int result,Intent data){
        super.onActivityResult(request,result,data);
        if(request==PICK&&chooser!=null){
            Uri[] selection=WebChromeClient.FileChooserParams.parseResult(result,data);
            if(result==RESULT_OK&&cameraOutput!=null) {
                File photo=ScanPhotoProvider.photo(this,cameraOutput);
                if(photo.length()==0 && data!=null && data.getExtras()!=null
                    && data.getExtras().get("data") instanceof android.graphics.Bitmap) {
                    android.graphics.Bitmap bitmap=(android.graphics.Bitmap)data.getExtras().get("data");
                    try(FileOutputStream output=new FileOutputStream(photo)) {
                        if(!bitmap.compress(android.graphics.Bitmap.CompressFormat.JPEG,92,output))throw new IOException();
                    } catch(IOException | RuntimeException failure) {photo.delete();}
                }
                if(photo.length()>0)selection=new Uri[]{cameraOutput};
            }
            // Chromium opens the stream asynchronously after onReceiveValue.
            if(cameraOutput!=null)revokeUriPermission(cameraOutput,Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
            if(selection!=null)for(Uri selected:selection) {
                if(selected==null||!"content".equals(selected.getScheme())
                    ||(getPackageName()+".update").equals(selected.getAuthority())
                    ||((getPackageName()+".photo").equals(selected.getAuthority())&&!selected.equals(cameraOutput))) {
                    selection=null;
                    break;
                }
            }
            chooser.onReceiveValue(selection);
            chooser=null;
        }
        if(request==EXPRESS_AUTH){
            if(result==RESULT_OK&&data!=null&&data.hasExtra(ExpressAuthPortal.ORDER_TOKEN)){
                waitingOrders=data.getStringExtra(ExpressAuthPortal.ORDER_TOKEN);
                deliverOrders();
            }else script("window.__nativeExpressChanged && window.__nativeExpressChanged("+(result==RESULT_OK)+")");
        }
        if(request==ACADEMIC&&result==RESULT_OK&&data!=null) {
            if("portal".equals(data.getStringExtra(AcademicPortal.MODE))) {
                campusPrefs().edit().putBoolean("portalConfirmed",true).apply();
            }
            waitingAcademic=data;
            deliverAcademic();
        }
        if(request==BACKUP) {
            String payload=pendingBackup;
            pendingBackup=null;
            if(result!=RESULT_OK||data==null||data.getData()==null) return;
            if(payload==null) {notice("备份导出已中断，请重新导出。");return;}
            Uri destination=data.getData();
            workers.execute(()->{
                try(OutputStream output=getContentResolver().openOutputStream(destination,"wt")) {
                    if(output==null) throw new IOException();
                    output.write(payload.getBytes(java.nio.charset.StandardCharsets.UTF_8));
                    output.flush();
                    notice("备份文件已保存");
                } catch(Exception failure) {notice("保存备份失败，请选择其他位置后重试。");}
            });
        }
    }
    private void deliverOrders(){
        if(!pageReady||waitingOrders==null)return;
        String pages=ExpressAuthPortal.OrderBatch.take(waitingOrders);
        waitingOrders=null;
        if(pages==null)notice("本次读取已失效，请重新读取。");
        else script("window.__orders && window.__orders("+pages+")");
    }

    private void deliverAcademic() {
        if(!pageReady||waitingAcademic==null) return;
        String mode=waitingAcademic.getStringExtra(AcademicPortal.MODE);
        String rows=AcademicPortal.takeRows(waitingAcademic);
        waitingAcademic=null;
        if(rows!=null&&mode!=null) script("window.__nativeAcademicRows && window.__nativeAcademicRows("+quote(mode)+","+quote(rows)+")");
    }
    @Override public void onBackPressed(){
        if(pageReady){script("window.__nativeBackInbox ? window.__nativeBackInbox() : false");}
        else super.onBackPressed();
    }
    @Override protected void onDestroy(){
        locationTimer.removeCallbacksAndMessages(null);
        LocationManager manager=getSystemService(LocationManager.class);
        if(manager!=null&&laundryLocation!=null) manager.removeUpdates(laundryLocation);
        laundryLocation=null;
        if(chooser!=null)chooser.onReceiveValue(null);
        clearScanPhoto(true);
        workers.shutdownNow();
        alarmWorker.shutdown();
        if(web!=null){web.removeJavascriptInterface("AndroidInbox");web.destroy();web=null;}
        super.onDestroy();
    }
    private void script(String js){runOnUiThread(()->{if(web!=null&&!isDestroyed()) web.evaluateJavascript(js,null);});}
    private void notice(String text){runOnUiThread(()->Toast.makeText(this,text,Toast.LENGTH_LONG).show());}
    private static String quote(String value){return JSONObject.quote(value);}
    private static byte[] bytes(InputStream in,int limit)throws IOException {
        ByteArrayOutputStream out=new ByteArrayOutputStream();
        byte[] buffer=new byte[8192];int total=0,n;
        while((n=in.read(buffer))!=-1){total+=n;if(total>limit)throw new IOException("input too large");out.write(buffer,0,n);}
        return out.toByteArray();
    }

    private void deliverWaitingIntent(){
        if(!pageReady||waitingIntent==null)return;
        Intent item=waitingIntent;waitingIntent=null;
        if(OPEN_CHAT.equals(item.getAction())){
            script("window.__nativeOpenChat && window.__nativeOpenChat()");
            return;
        }
        if(TodayWidget.OPEN_TODAY.equals(item.getAction())){
            String page="schedule".equals(item.getStringExtra("section"))?"schedule":"workspace";
            String date=item.getStringExtra(TodayWidget.EXTRA_DATE);
            if(date==null||!date.matches("\\d{4}-\\d{2}-\\d{2}"))date="";
            script("window.__nativeOpenToday && window.__nativeOpenToday("+quote(page)+","+quote(date)+")");
            return;
        }
        if(!Intent.ACTION_SEND.equals(item.getAction()))return;
        Uri stream=Build.VERSION.SDK_INT>=33?item.getParcelableExtra(Intent.EXTRA_STREAM,Uri.class):item.getParcelableExtra(Intent.EXTRA_STREAM);
        if(stream==null&&item.getClipData()!=null&&item.getClipData().getItemCount()>0) stream=item.getClipData().getItemAt(0).getUri();
        if(stream==null){
            CharSequence shared=item.getCharSequenceExtra(Intent.EXTRA_TEXT);
            if(shared!=null&&!shared.toString().trim().isEmpty()) script("window.__nativeInboxShare && window.__nativeInboxShare('text',"+quote(shared.subSequence(0,Math.min(shared.length(),14000)).toString())+")");
            return;
        }
        final Uri uri=stream;
        if(!"content".equals(uri.getScheme())) {notice("无法读取该分享文件，请在应用内选择文件。");return;}
        workers.execute(()->{
            String mime=getContentResolver().getType(uri);
            if(mime==null)mime=item.getType()==null?"application/octet-stream":item.getType();
            boolean word=DOCX.equals(mime)||DOC.equals(mime);
            String name=mime.startsWith("image/")?"分享的截图.png":word?(DOC.equals(mime)?"文档.doc":"文档.docx"):"工作表.xlsx";
            try(Cursor cursor=getContentResolver().query(uri,new String[]{OpenableColumns.DISPLAY_NAME},null,null,null)){
                if(cursor!=null&&cursor.moveToFirst()&&cursor.getString(0)!=null)name=cursor.getString(0);
            }catch(Exception ignored){}
            try(InputStream in=getContentResolver().openInputStream(uri)){
                if(in==null)throw new IOException();
                String data=Base64.encodeToString(bytes(in,12*1024*1024),Base64.NO_WRAP);
                String lower=name.toLowerCase(Locale.ROOT);
                String mode=mime.startsWith("image/")?"image":word||lower.endsWith(".doc")||lower.endsWith(".docx")?"word":
                    lower.endsWith(".json")||"application/json".equals(mime)?"backup":lower.endsWith(".txt")?"text-file":"table";
                script("window.__nativeInboxShare && window.__nativeInboxShare("+quote(mode)+","+quote(data)+","+quote(name)+","+quote(mime)+")");
            }catch(Exception failure){notice("读不到分享文件，或文件超过 12 MB。");}
        });
    }

    private void setting(String action) {
        try { startActivity(new Intent(action,Uri.parse("package:"+getPackageName()))); }
        catch(ActivityNotFoundException ignored){notice("此手机没有对应的系统设置入口。");}
    }
    private boolean notifications(){
        return Build.VERSION.SDK_INT<33||checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)==PackageManager.PERMISSION_GRANTED;
    }
    private void settingsPanel(){
        if(!active)return;
        NotificationManager nm=getSystemService(NotificationManager.class);
        boolean overlay=PetOverlay.wanted(this)&&Settings.canDrawOverlays(this);
        boolean fullscreen=Build.VERSION.SDK_INT<34||nm.canUseFullScreenIntent();
        String[] rows={
            "精确闹钟 · "+(AlarmScheduler.allowed(this)?"已允许":"去开启"),
            "通知 · "+(notifications()?"已允许":"去开启"),
            "锁屏全屏显示 · "+(fullscreen?"已允许":"去开启"),
            "桌面夙烟 · "+(overlay?"点击关闭":"点击开启"),
            "15 秒后测试一次闹铃"
        };
        new AlertDialog.Builder(this).setTitle("安卓提醒与桌面助手").setItems(rows,(dialog,index)->{
            switch(index){
                case 0: if(Build.VERSION.SDK_INT>=31)setting(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM);else notice("当前系统允许精确闹钟。");break;
                case 1: if(!notifications()&&Build.VERSION.SDK_INT>=33)requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},NOTIFICATIONS);
                    else startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE,getPackageName()));break;
                case 2: if(Build.VERSION.SDK_INT>=34)setting(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT);else notice("当前系统支持锁屏展示。");break;
                case 3: if(overlay){PetOverlay.wanted(this,false);stopService(new Intent(this,PetOverlay.class));notice("桌面夙烟已关闭。");}
                    else if(!Settings.canDrawOverlays(this)){askOverlay=true;setting(Settings.ACTION_MANAGE_OVERLAY_PERMISSION);}
                    else {PetOverlay.wanted(this,true);PetOverlay.start(this);notice("按 Home 返回桌面可测试夙烟悬浮。");} break;
                case 4: if(AlarmScheduler.test(this))notice("已安排 15 秒后响铃，可以锁屏试一下。");
                    else notice("请先允许「闹钟和提醒」权限，再进行测试。");break;
                default: break;
            }
        }).setNegativeButton("关闭",null).show();
    }
    private void refreshAssistant(){script("window.__refreshAssistantConnection && window.__refreshAssistantConnection()");}

    private void configureAssistant() {
        if(!active)return;
        EditText keyInput = new EditText(this);
        keyInput.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        keyInput.setSingleLine(true);
        keyInput.setSaveEnabled(false);
        ScrollView field = new ScrollView(this);
        LinearLayout form = new LinearLayout(this);
        form.setOrientation(LinearLayout.VERTICAL);
        int inset = Math.round(24 * getResources().getDisplayMetrics().density);
        form.setPadding(inset, 0, inset, 0);
        field.addView(form);
        RadioGroup providers = new RadioGroup(this);
        RadioButton official = new RadioButton(this), campus = new RadioButton(this);
        official.setId(android.view.View.generateViewId());
        campus.setId(android.view.View.generateViewId());
        official.setText("DeepSeek 官方接口\napi.deepseek.com · deepseek-flash");
        campus.setText("湖南师大开物接口\nmodels.hunnu.edu.cn · deepseek-v4.1-flash");
        providers.addView(official);
        providers.addView(campus);
        form.addView(providers);
        form.addView(keyInput);
        providers.setOnCheckedChangeListener((group, id) -> {
            keyInput.getText().clear();
            keyInput.setError(null);
            keyInput.setHint(id == campus.getId() ? "湖南师大开物 API 令牌" : "DeepSeek API 密钥");
        });
        providers.check(AssistantConnection.PROVIDER_HUNNU.equals(assistant.provider()) ? campus.getId() : official.getId());
        boolean configured = assistant.configured();
        boolean personal = assistant.personalBuild();
        String message = configured ? "当前已配置：" + AssistantConnection.providerLabel(assistant.provider()) + "。可切换接口或更换密钥。"
            : "当前离线。请选择接口并填写自己的密钥或令牌，测试通过后将加密保存在本机。";
        AlertDialog.Builder prompt = new AlertDialog.Builder(this).setTitle("夙烟 · 联网设置")
            .setMessage(message)
            .setView(field).setNegativeButton("取消", null).setPositiveButton("测试并保存", null);
        if(configured) prompt.setNeutralButton(personal ? "关闭联网" : "移除密钥", (dialog, which) -> {
            assistant.clear();
            refreshAssistant();
            notice("已切换到离线识别。");
        });
        else if(personal) prompt.setNeutralButton("启用预配密钥", (dialog, which) -> {
            assistant.enablePersonal();
            refreshAssistant();
            notice("已启用夙烟联网识别。");
        });
        AlertDialog dialog = prompt.create();
        dialog.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        dialog.show();
        Button save = dialog.getButton(AlertDialog.BUTTON_POSITIVE);
        save.setOnClickListener(view -> {
            String selectedProvider = campus.isChecked() ? AssistantConnection.PROVIDER_HUNNU : AssistantConnection.PROVIDER_DEEPSEEK;
            String key = keyInput.getText().toString();
            if (!AssistantConnection.validKey(key)) { keyInput.setError("请输入有效格式的 API 密钥。"); return; }
            official.setEnabled(false);
            campus.setEnabled(false);
            keyInput.setEnabled(false);
            save.setEnabled(false);
            save.setText("正在测试…");
            if (configured || personal) dialog.getButton(AlertDialog.BUTTON_NEUTRAL).setEnabled(false);
            workers.execute(() -> {
                String error = null;
                try { assistant.test(selectedProvider, key); }
                catch (AssistantConnection.Failure failure) { error = failure.getMessage(); }
                String result = error;
                runOnUiThread(() -> {
                    if (!dialog.isShowing() || isDestroyed()) return;
                    String failure = result;
                    if (failure == null) {
                        try { assistant.save(selectedProvider, key); }
                        catch (Exception e) { failure = "手机未能加密保存密钥，请重试。"; }
                    }
                    if (failure == null) {
                        keyInput.getText().clear();
                        dialog.dismiss();
                        refreshAssistant();
                        notice("夙烟已联网（" + AssistantConnection.providerLabel(selectedProvider) + "）");
                    } else {
                        official.setEnabled(true);
                        campus.setEnabled(true);
                        keyInput.setEnabled(true);
                        keyInput.setError(failure);
                        save.setEnabled(true);
                        save.setText("测试并保存");
                        if (configured || personal) dialog.getButton(AlertDialog.BUTTON_NEUTRAL).setEnabled(true);
                    }
                });
            });
        });
    }

    private final class NativeBridge {
        @JavascriptInterface public boolean alarmPermission(){return AlarmScheduler.allowed(MainActivity.this);}
        @JavascriptInterface public void syncTasks(String tasks){
            if(!alarmWorker.isShutdown())alarmWorker.execute(()->{
                String previous=AlarmScheduler.taskSnapshot(MainActivity.this);
                AlarmScheduler.sync(MainActivity.this,tasks);
                if(!previous.equals(AlarmScheduler.taskSnapshot(MainActivity.this)))TodayWidget.updateTasks(MainActivity.this);
            });
        }
        @JavascriptInterface public void syncSchedule(String schedule){
            if(!alarmWorker.isShutdown())alarmWorker.execute(()->TodayWidget.updateSchedule(MainActivity.this,schedule));
        }
        @JavascriptInterface public boolean todayWidgetInstalled(){return TodayWidget.installed(MainActivity.this);}
        @JavascriptInterface public void pinTodayWidget(){
            runOnUiThread(()->{
                boolean requested=active&&TodayWidget.pin(MainActivity.this);
                script("window.__nativeWidgetRequest && window.__nativeWidgetRequest("+requested+")");
            });
        }
        @JavascriptInterface public void openLauncher(){
            runOnUiThread(()->{
                if(!active)return;
                if(!alarmWorker.isShutdown())alarmWorker.execute(()->TodayWidget.refresh(MainActivity.this));
                try {startActivity(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));}
                catch(ActivityNotFoundException failure){moveTaskToBack(true);}
            });
        }
        @JavascriptInterface public void openSettings(){runOnUiThread(MainActivity.this::settingsPanel);}
        @JavascriptInterface public void configureAssistant(){runOnUiThread(MainActivity.this::configureAssistant);}
        @JavascriptInterface public void openAcademic(String mode,int days) {openAcademicRoom(mode,days,"");}
        @JavascriptInterface public void openAcademicRoom(String mode,int days,String room) {
            if(!"courses".equals(mode)&&!"grades".equals(mode)&&!"browser".equals(mode)&&!"borrow-room".equals(mode)&&!"portal".equals(mode)&&!"electricity".equals(mode)&&!"venues".equals(mode)&&!"exams".equals(mode)) return;
            runOnUiThread(()->{
                if(!active)return;
                if("browser".equals(mode)) {
                    try {startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(AcademicPortal.EAMS_HOME_URL)));}
                    catch(ActivityNotFoundException failure) {notice("没有可用的浏览器。");}
                } else startActivityForResult(new Intent(MainActivity.this,AcademicPortal.class).putExtra(AcademicPortal.MODE,mode)
                    .putExtra(AcademicPortal.ELECTRICITY_DAYS,days)
                    .putExtra(AcademicPortal.ELECTRICITY_ROOM,room!=null&&room.length()<=64?room:""),ACADEMIC);
            });
        }
        @JavascriptInterface public void launchPayment(String origin) {
            String payment="wechat".equals(origin)?"com.tencent.mm":"alipay".equals(origin)?"com.eg.android.AlipayGphone":"";
            if(payment.isEmpty())return;
            runOnUiThread(()->{
                if(!active)return;
                Intent launch=getPackageManager().getLaunchIntentForPackage(payment);
                if(launch==null){notice("手机上没有安装对应的支付应用。");return;}
                try{startActivity(launch);}catch(ActivityNotFoundException failure){notice("无法打开支付应用。");}
            });
        }
        @JavascriptInterface public void exportBackup(String payload,String filename) {
            if(payload==null||payload.length()>2400000||filename==null||!filename.matches("(?:栖麓|事项收件箱)备份-\\d{4}-\\d{2}-\\d{2}\\.json")) return;
            runOnUiThread(()->{
                if(!active||pendingBackup!=null)return;
                pendingBackup=payload;
                try {
                    startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).setType("application/json")
                        .addCategory(Intent.CATEGORY_OPENABLE).putExtra(Intent.EXTRA_TITLE,filename),BACKUP);
                } catch(ActivityNotFoundException failure) {pendingBackup=null;notice("当前手机无法打开文件保存器。");}
            });
        }

        @JavascriptInterface public void requestLaundryLocation() {
            runOnUiThread(()->{
                if(!active||laundryLocation!=null||locationPermissionPending) return;
                if(locationAllowed()) locateLaundry();
                else {
                    locationPermissionPending=true;
                    requestPermissions(new String[]{Manifest.permission.ACCESS_COARSE_LOCATION,Manifest.permission.ACCESS_FINE_LOCATION},LOCATION_PERMISSION);
                }
            });
        }
        @JavascriptInterface public boolean academicSignedIn() { return campusPrefs().getBoolean("portalConfirmed",false); }
        @JavascriptInterface public void clearAcademicLogin() {
            runOnUiThread(()->{
                campusPrefs().edit().remove("portalConfirmed").apply();
                WebSessionCleaner.clear(MainActivity.this,"academic",()->{
                    script("window.__nativeCampusRefresh && window.__nativeCampusRefresh()");
                    notice("校内网页登录态已清除。");
                });
            });
        }
        @JavascriptInterface public boolean smsPermissionStatus() {
            return checkSelfPermission(Manifest.permission.READ_SMS)==PackageManager.PERMISSION_GRANTED;
        }
        @JavascriptInterface public void requestSmsScan() {
            runOnUiThread(()->{
                if(!active) return;
                if(smsPermissionStatus()) scanParcelSms();
                else if(!smsPermissionRequested) {
                    smsPermissionRequested=true;
                    requestPermissions(new String[]{Manifest.permission.READ_SMS},SMS_PERMISSION);
                }
            });
        }
        @JavascriptInterface public void openExpressLogin(String platform) {
            if(!ExpressAuthPortal.validMode(platform))return;
            runOnUiThread(()->{
                if(active)startActivityForResult(new Intent(MainActivity.this,ExpressAuthPortal.class)
                    .putExtra(ExpressAuthPortal.PLATFORM,platform),EXPRESS_AUTH);
            });
        }
        @JavascriptInterface public void openPickupTarget(String target) {
            if(target!=null) runOnUiThread(()->{if(active) openPickup(target);});
        }
        @JavascriptInterface public void openUJingPay(String target,String qrUrl) {
            runOnUiThread(()->{
                if(!active)return;
                if("alipay".equals(target)) {
                    String app="com.eg.android.AlipayGphone";
                    String launch="alipays://platformapi/startapp?";
                    for(String url:UJingClient.alipayLaunchUrls(qrUrl))if(openApp(app,url))return;
                    if(openApp(app,launch+"saId=10000007")||openApp(app,null))return;
                    notice("未安装支付宝，请安装后扫码洗衣。");
                }else if("ujing".equals(target)){
                    if(openApp("com.midea.vm.washer",null)||openApp("com.midea.ai.ujing",null)
                        ||openApp("com.midea.ujing",null)||openApp("com.ujing.app",null))return;
                    notice("未找到 U净客户端。");
                }
            });
        }
        @JavascriptInterface public void prepareLaundryNotifications() {
            if(Build.VERSION.SDK_INT>=33&&checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)
                runOnUiThread(()->{if(active)requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},NOTIFICATIONS);});
        }
        @JavascriptInterface public void notifyLaundry(String name) {
            if(name!=null&&name.length()<=100) runOnUiThread(()->notifyAvailableLaundry(name));
        }

        @JavascriptInterface public void exitUi(){runOnUiThread(()->moveTaskToBack(true));}
        @JavascriptInterface public void request(String id,String route,String body){
            boolean word="word".equals(route);
            boolean updating=AppUpdater.handles(route);
            boolean ujing=UJingClient.handles(route);
            boolean school=HunnuClient.handles(route);
            boolean express=ExpressClient.handles(route);
            if((!updating&&!ujing&&!school&&!express&&!Arrays.asList("status","completion","word").contains(route))||id==null||id.length()>60||body==null||body.length()>(word?16_800_000:8_000_000)||workers.isShutdown())return;
            if("express_logout".equals(route)){
                runOnUiThread(()->{
                    try{
                        JSONObject parameters=new JSONObject(body);
                        String platform=parameters.optString("platform");
                        String result=new ExpressClient(MainActivity.this).request(route,parameters).toString();
                        WebSessionCleaner.clear(MainActivity.this,platform,()->finishNativeRequest(id,200,result));
                    }catch(Exception failure){
                        finishNativeRequest(id,502,"{\"error\":\"无法清除该平台的网页登录态。\"}");
                    }
                });
                return;
            }
            workers.execute(()->{
                int status=200;
                String json;
                try{
                    if(updating) {
                        if(body.length()>2048)throw new IllegalArgumentException();
                        json=updater.request(route,new JSONObject(body)).toString();
                    }else if(express) {
                        if(body.length()>2048)throw new IllegalArgumentException();
                        json=new ExpressClient(MainActivity.this).request(route,new JSONObject(body)).toString();
                    }else if(school) {
                        if(body.length()>2048) throw new IllegalArgumentException();
                        json=schoolClient.request(route,new JSONObject(body)).toString();
                    } else if(ujing) {
                        if(body.length()>2048) throw new UJingClient.Failure("U净请求无效。");
                        json=laundry.request(route,new JSONObject(body)).toString();
                    } else if("status".equals(route)) {
                        json=new JSONObject().put("enabled",assistant.configured()).put("provider",assistant.provider()).put("wordUpload",assistant.supportsWordUpload()).toString();
                    } else {
                        JSONObject request=new JSONObject(body);
                        String system=request.getString("system");
                        Object input=request.get("input");
                        int limit=request.getInt("limit");
                        if(system.length()>6000 || !(input instanceof String || input instanceof JSONArray) || limit<1 || limit>6000) {
                            throw new AssistantConnection.Failure("夙烟请求内容无效。");
                        }
                        if(word) {
                            byte[] document=Base64.decode(request.getString("document"),Base64.NO_WRAP);
                            if(!(input instanceof String)||document.length==0||document.length>12*1024*1024) {
                                throw new AssistantConnection.Failure("Word 文件需小于 12 MB。");
                            }
                            json=assistant.completeWord(system,(String)input,limit,document,request.getBoolean("legacy")).toString();
                        } else json=assistant.complete(system,input,limit,request.optInt("timeoutMs",50000)).toString();
                    }
                }catch(Exception failure){
                    status=502;
                    String message=failure instanceof AssistantConnection.Failure||failure instanceof UJingClient.Failure||failure instanceof ExpressClient.Failure||failure instanceof AppUpdater.Failure?failure.getMessage() :updating?"更新服务暂不可用，请稍后重试。":express?"快递平台暂不可用，请重新连接或打开原 App。":school?"暂时无法查询校园实时数据，请稍后重试。":ujing?"暂时无法连接 U净，请稍后重试。":"夙烟暂时无法处理这次请求。";
                    json="{\"error\":"+quote(message)+"}";
                }
                finishNativeRequest(id,status,json);
            });
        }
    }
    private void finishNativeRequest(String id,int status,String json){
        script("window.__nativeInboxResult && window.__nativeInboxResult("+quote(id)+","+status+","+quote(json)+")");
    }

}

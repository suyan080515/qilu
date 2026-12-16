package cn.suyan.inbox;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.provider.Settings;
import java.io.*;
import java.net.URI;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.text.SimpleDateFormat;
import java.util.*;
import java.util.concurrent.*;
import java.util.zip.GZIPInputStream;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONArray;
import org.json.JSONObject;

/** All update decisions are based on validated native metadata, never a WebView-supplied URL or file. */
final class AppUpdater {
    private static final String REPO="suyan080515/qilu";
    private static final String GITEE_REPO="serenitysuyan515/qilu";
    private static final String GITEE="https://gitee.com/"+GITEE_REPO+"/releases/";
    private static final String GITHUB="https://github.com/"+REPO+"/releases/";
    private static final String FAST="https://ghfast.top/", PROXY="https://gh-proxy.com/";
    private static final long LIMIT=80L*1024*1024;
    private static final String VERSION="[0-9]{1,9}\\.[0-9]{1,9}\\.[0-9]{1,9}";
    private static final String[][] SOURCES={
        {"Gitee 国内源","https://gitee.com/api/v5/repos/"+GITEE_REPO+"/contents/version.json?ref=main"},
        {"Gitee 国内备用","https://gitee.com/"+GITEE_REPO+"/raw/main/version.json"},
        {"GitHub 发行页","https://api.github.com/repos/"+REPO+"/releases/latest"},
        {"国内加速 CDN","https://testingcf.jsdelivr.net/gh/"+REPO+"@main/version.json"},
        {"Fastly CDN","https://fastly.jsdelivr.net/gh/"+REPO+"@main/version.json"},
        {"国内加速镜像",FAST+"https://raw.githubusercontent.com/"+REPO+"/main/version.json"},
        {"Gitee 发行页","https://gitee.com/api/v5/repos/"+GITEE_REPO+"/releases/latest"},
        {"GitHub 官方源","https://raw.githubusercontent.com/"+REPO+"/main/version.json"}
    };

    static final class Failure extends Exception {
        Failure(String message){super(message);}
    }

    static boolean handles(String route) {
        return Arrays.asList("update_status","update_check","update_download","update_install","update_open_url").contains(route);
    }

    static boolean isNewer(int currentCode,String currentName,int latestCode,String latestName) {
        if(currentCode>0&&latestCode>0)return latestCode>currentCode;
        if(currentName==null||latestName==null||!currentName.matches(VERSION)||!latestName.matches(VERSION))return false;
        String[] a=currentName.split("\\."), b=latestName.split("\\.");
        for(int i=0;i<3;i++){
            int difference=Integer.parseInt(b[i])-Integer.parseInt(a[i]);
            if(difference!=0)return difference>0;
        }
        return false;
    }

    private static URI https(String url) {
        if(url==null||url.length()>8192||url.contains("\\"))return null;
        try {
            URI uri=new URI(url);
            if(!"https".equals(uri.getScheme())||uri.getRawUserInfo()!=null||uri.getHost()==null
                ||uri.getFragment()!=null||(uri.getPort()!=-1&&uri.getPort()!=443))return null;
            return uri;
        } catch(Exception invalid){return null;}
    }

    // Repository links and the two fixed proxies must point to this project.
    private static boolean apkLink(String url) {
        URI uri=https(url);
        if(uri==null||url.length()>1024||!uri.getPath().toLowerCase(Locale.ROOT).endsWith(".apk")
            ||uri.getPath().contains("..")||uri.getPath().contains("\\"))return false;
        String host=uri.getHost();
        if(url.startsWith(GITEE+"download/")||url.startsWith(GITHUB+"download/"))return true;
        if(url.startsWith(FAST+GITHUB+"download/")||url.startsWith(PROXY+GITHUB+"download/"))return true;
        return "foruda.gitee.com".equals(host)||"objects.githubusercontent.com".equals(host)
            ||"release-assets.githubusercontent.com".equals(host);
    }

    static boolean trustedRedirect(String url) {
        URI uri=https(url);
        if(uri==null)return false;
        String host=uri.getHost().toLowerCase(Locale.ROOT);
        return host.equals("gitee.com")||host.endsWith(".gitee.com")||host.endsWith(".giteeusercontent.com")
            ||host.matches("[a-z0-9.-]+\\.oss-[a-z0-9-]+\\.aliyuncs\\.com")
            ||host.equals("github.com")||host.equals("api.github.com")||host.endsWith(".githubusercontent.com")
            ||host.endsWith(".jsdelivr.net")||host.equals("ghfast.top")||host.equals("gh-proxy.com");
    }

    static List<String> candidateApkUrls(JSONObject meta) {
        LinkedHashSet<String> urls=new LinkedHashSet<>();
        JSONArray direct=meta.optJSONArray("directUrls");
        if(direct!=null)for(int i=0;i<direct.length()&&urls.size()<6;i++){
            String url=direct.optString(i);
            if(apkLink(url))urls.add(url);
        }
        String gitee=meta.optString("giteeApkUrl"), original=meta.optString("apkUrl");
        if(apkLink(gitee))urls.add(gitee);
        if(apkLink(original)){
            if(original.startsWith(GITHUB+"download/")){
                urls.add(FAST+original);
                urls.add(PROXY+original);
            }
            urls.add(original);
        }
        return new ArrayList<>(urls);
    }

    static JSONObject parseMetadata(String json,String sourceLabel) throws Exception {
        JSONObject raw=new JSONObject(json);
        boolean release=raw.has("tag_name");
        if(raw.optBoolean("draft")||raw.optBoolean("prerelease"))throw new IOException();
        String version=(release?raw.optString("tag_name"):raw.optString("versionName")).trim().replaceFirst("^[vV]","");
        int code=release?0:raw.optInt("versionCode");
        if(!version.matches(VERSION)||(!release&&code<=0))throw new IOException();
        String tag="v"+version;
        String github=raw.optString("apkUrl"), gitee=raw.optString("giteeApkUrl");
        String sha=raw.optString("sha256").trim();
        long size=raw.optLong("apkSize",0);
        JSONArray notes=raw.optJSONArray("notes");
        if(release){
            JSONArray assets=raw.optJSONArray("assets");
            boolean found=false;
            for(int i=0;assets!=null&&i<assets.length();i++){
                JSONObject item=assets.optJSONObject(i);
                if(item==null)continue;
                String link=item.optString("browser_download_url");
                if(!apkLink(link))continue;
                if(link.startsWith(GITEE))gitee=link;
                else github=link;
                size=item.optLong("size",0);
                String digest=item.optString("digest");
                if(digest.startsWith("sha256:"))sha=digest.substring(7);
                found=true;
                break;
            }
            if(!found)throw new IOException();
            notes=new JSONArray(Arrays.asList(raw.optString("body").split("\\r?\\n")));
        }
        if(size<0||size>LIMIT||(!sha.isEmpty()&&!sha.matches("[0-9a-fA-F]{64}")))throw new IOException();
        if(!release&&github.isEmpty()&&gitee.isEmpty())throw new IOException();
        if(github.isEmpty())github=GITHUB+"download/"+tag+"/"+tag+".apk";
        if(!apkLink(github)||(!gitee.isEmpty()&&!apkLink(gitee)))throw new IOException();
        JSONArray lines=new JSONArray(), direct=new JSONArray(), supplied=raw.optJSONArray("directUrls");
        for(int i=0;notes!=null&&i<notes.length()&&lines.length()<20;i++){
            if(!(notes.opt(i) instanceof String))continue;
            String note=notes.optString(i).replaceFirst("^\\s*[-*#]+\\s*","").trim();
            if(!note.isEmpty())lines.put(note.substring(0,Math.min(note.length(),240)));
        }
        for(int i=0;supplied!=null&&i<supplied.length()&&direct.length()<6;i++)
            if(apkLink(supplied.optString(i)))direct.put(supplied.optString(i));
        return new JSONObject().put("versionName",version).put("versionCode",code).put("source",sourceLabel)
            .put("sha256",sha.toLowerCase(Locale.ROOT)).put("apkSize",size).put("notes",lines)
            .put("giteeReleaseUrl",gitee.isEmpty()?"":GITEE+"tag/"+tag).put("releaseUrl",GITHUB+"tag/"+tag)
            .put("directUrls",direct).put("giteeApkUrl",gitee).put("apkUrl",github);
    }

    static String readMetadata(InputStream input,String encoding) throws IOException {
        BufferedInputStream stream=new BufferedInputStream(input);
        stream.mark(2);
        boolean compressed=stream.read()==0x1f&&stream.read()==0x8b;
        stream.reset();
        if(encoding!=null&&encoding.toLowerCase(Locale.ROOT).contains("gzip"))compressed=true;
        try(InputStream source=compressed?new GZIPInputStream(stream):stream){
            ByteArrayOutputStream data=new ByteArrayOutputStream();
            byte[] buffer=new byte[8192];
            for(int n;(n=source.read(buffer))!=-1;){
                if(data.size()+n>1024*1024)throw new IOException();
                data.write(buffer,0,n);
            }
            return data.toString("UTF-8");
        }
    }

    private static HttpsURLConnection connect(String address,boolean apk) throws IOException {
        for(int redirects=0;redirects<=5;redirects++){
            if(!trustedRedirect(address))throw new IOException();
            HttpsURLConnection connection=(HttpsURLConnection)new URL(address).openConnection();
            boolean keep=false;
            try {
                boolean gitee="gitee.com".equals(connection.getURL().getHost());
                connection.setInstanceFollowRedirects(false);
                connection.setUseCaches(false);
                connection.setConnectTimeout(apk?(gitee?3000:4500):2200);
                connection.setReadTimeout(apk?15000:2500);
                connection.setRequestProperty("User-Agent","Qilu-Android-Updater");
                connection.setRequestProperty("Accept-Encoding",apk?"identity":"gzip");
                if(gitee)connection.setRequestProperty("Referer","https://gitee.com/");
                int code=connection.getResponseCode();
                if(code==301||code==302||code==303||code==307||code==308){
                    String next=connection.getHeaderField("Location");
                    if(next==null)throw new IOException();
                    address=new URL(connection.getURL(),next).toString();
                    continue;
                }
                if(code!=200&&!(apk&&code==206))throw new IOException();
                if(apk&&connection.getContentLengthLong()>LIMIT)throw new IOException();
                keep=true;
                return connection;
            } finally {if(!keep)connection.disconnect();}
        }
        throw new IOException();
    }

    interface Opener {InputStream open(String url) throws Exception;}
    interface Progress {void publish(String phase,String url,long bytes,long total);}
    interface ArchiveCheck {void verify(File file) throws Exception;}

    private static final class ApkStream extends FilterInputStream {
        final HttpsURLConnection connection;
        ApkStream(HttpsURLConnection connection) throws IOException {
            super(connection.getInputStream());
            this.connection=connection;
        }
        @Override public void close() throws IOException {
            try {super.close();} finally {connection.disconnect();}
        }
    }

    private static InputStream openApk(String address) throws IOException {
        HttpsURLConnection connection=connect(address,true);
        try {
            return new ApkStream(connection);
        } catch(IOException unavailable){connection.disconnect();throw unavailable;}
    }

    private static void requireZip(BufferedInputStream stream) throws IOException {
        stream.mark(4);
        if(stream.read()!='P'||stream.read()!='K'||stream.read()!=3||stream.read()!=4)throw new IOException();
        stream.reset();
    }

    static String checksum(File file) throws Exception {
        MessageDigest digest=MessageDigest.getInstance("SHA-256");
        try(InputStream input=new FileInputStream(file)){
            byte[] block=new byte[65536];
            for(int n;(n=input.read(block))!=-1;)digest.update(block,0,n);
        }
        StringBuilder hex=new StringBuilder();
        for(byte value:digest.digest())hex.append(String.format(Locale.ROOT,"%02x",value&255));
        return hex.toString();
    }

    static void verifyFile(File file,JSONObject meta) throws Exception {
        long expected=meta.optLong("apkSize");
        if(file.length()<4||file.length()>LIMIT||(expected>0&&file.length()!=expected))throw new IOException();
        try(BufferedInputStream in=new BufferedInputStream(new FileInputStream(file))){requireZip(in);}
        String sha=meta.optString("sha256");
        if(!sha.isEmpty()&&!checksum(file).equalsIgnoreCase(sha))throw new IOException();
    }

    // Stagger header probes. Only one stream ever writes the file. Probes still in flight
    // when the winner finishes close their own connections, even if the client has left.
    private static final class Probe implements AutoCloseable {
        final String url;
        BufferedInputStream stream;
        long contentLength;
        Probe(String url){this.url=url;}
        @Override public void close(){
            if(stream!=null)try{stream.close();}catch(IOException ignored){}
        }
    }

    static String downloadFirst(JSONObject meta,File temp,Opener opener,Progress progress,ArchiveCheck check) throws Exception {
        List<String> urls=candidateApkUrls(meta);
        ExecutorService pool=Executors.newFixedThreadPool(3);
        BlockingQueue<Probe> results=new LinkedBlockingQueue<>();
        long expected=meta.optLong("apkSize");
        int started=0,completed=0;
        try {
            boolean startNext=true;
            while(completed<urls.size()){
                if(startNext&&started<urls.size()){
                    String url=urls.get(started++);
                    progress.publish("downloading",url,0,expected);
                    pool.execute(()->{
                        Probe probe=new Probe(url);
                        try {
                            InputStream input=opener.open(url);
                            probe.stream=new BufferedInputStream(input);
                            if(input instanceof ApkStream)probe.contentLength=((ApkStream)input).connection.getContentLengthLong();
                            requireZip(probe.stream);
                        } catch(Exception invalid){probe.close();probe.stream=null;}
                        synchronized(results){
                            if(pool.isShutdown())probe.close();
                            else results.add(probe);
                        }
                    });
                }
                Probe ready=started<urls.size()?results.poll(450,TimeUnit.MILLISECONDS):results.take();
                startNext=ready==null||results.isEmpty();
                if(ready==null)continue;
                completed++;
                if(ready.stream==null)continue;
                try(Probe selected=ready){
                    long bytes=0, length=expected>0?expected:Math.max(0,selected.contentLength);
                    byte[] block=new byte[65536];
                    try(OutputStream out=new BufferedOutputStream(new FileOutputStream(temp))){
                        for(int n;(n=selected.stream.read(block))!=-1;){
                            bytes+=n;
                            if(bytes>LIMIT||(expected>0&&bytes>expected))throw new IOException();
                            out.write(block,0,n);
                            progress.publish("downloading",selected.url,bytes,length);
                        }
                    }
                    if(length>0&&length!=bytes)throw new IOException();
                    progress.publish("verifying",selected.url,bytes,bytes);
                    verifyFile(temp,meta);
                    check.verify(temp);
                    return selected.url;
                } catch(Exception invalid){Files.deleteIfExists(temp.toPath());}
            }
            throw new Failure("所有线路均未取得有效安装包，请重新检查更新或稍后重试。");
        } finally {
            synchronized(results){pool.shutdownNow();}
            for(Probe unused:results)unused.close();
        }
    }

    private static AppUpdater instance;
    static synchronized AppUpdater get(Context context) {
        if(instance==null)instance=new AppUpdater(context.getApplicationContext());
        return instance;
    }

    private final Context context;
    private final SharedPreferences prefs;
    private final ExecutorService downloader=Executors.newSingleThreadExecutor();
    private final PackageInfo installed;
    private JSONObject meta;
    private String phase="idle", mirror="", error="";
    private long downloaded,total;
    private boolean checking,inspectCache;

    private AppUpdater(Context app) {
        context=app;
        prefs=context.getSharedPreferences("app_updater",Context.MODE_PRIVATE);
        try {
            installed=context.getPackageManager().getPackageInfo(context.getPackageName(),0);
        } catch(PackageManager.NameNotFoundException impossible){throw new IllegalStateException(impossible);}
        try {
            meta=new JSONObject(prefs.getString("metadata",""));
            if(!meta.optString("versionName").matches(VERSION))meta=null;
        } catch(Exception unavailable){meta=null;}
        inspectCache=true;
    }

    private boolean available() {
        return meta!=null&&isNewer(installed.versionCode,installed.versionName,meta.optInt("versionCode"),meta.optString("versionName"));
    }

    private boolean busy(){return "downloading".equals(phase)||"verifying".equals(phase);}

    private File target(JSONObject info) throws IOException {
        return UpdateApkProvider.resolve(context.getCacheDir(),"qilu-"+info.optString("versionName")+".apk");
    }

    private void restoreVerifiedDownload() throws Exception {
        inspectCache=false;
        if(!busy())new File(new File(context.getCacheDir(),"updates"),"pending.apk").delete();
        if(!available())return;
        File cached=target(meta);
        if(!cached.isFile())return;
        try {
            verifyFile(cached,meta);
            verifyArchive(cached,meta);
            publish("ready","",cached.length(),cached.length());
        } catch(Exception invalid){cached.delete();}
    }

    private synchronized JSONObject status() throws Exception {
        // Keep hashing and package inspection off the Activity startup/UI thread.
        if(inspectCache&&!busy())restoreVerifiedDownload();
        int percent=total>0?(int)Math.min(100,downloaded*100/total):0;
        return new JSONObject().put("currentCode",installed.versionCode).put("currentName",installed.versionName)
            .put("checkedAtMs",prefs.getLong("checkedAtMs",0))
            .put("lastCheckedAt",prefs.getString("lastCheckedAt","")).put("latest",meta)
            .put("available",available()).put("checking",checking).put("phase",phase).put("percent",percent)
            .put("downloadedBytes",downloaded).put("totalBytes",total).put("mirror",mirror).put("error",error);
    }

    private synchronized void publish(String state,String url,long bytes,long expected) {
        phase=state;
        downloaded=bytes;
        total=expected;
        mirror=url.isEmpty()?"":url.contains("gitee.com/")?"Gitee 国内源":url.startsWith(FAST)?"国内加速镜像 1":
            url.startsWith(PROXY)?"国内加速镜像 2":url.startsWith(GITHUB)?"GitHub 官方源":"直连下载";
        error="";
    }

    interface MetadataReader {
        JSONObject read(String label,String url) throws Exception;
    }

    private static JSONObject fetchMetadata(String label,String url) throws Exception {
        HttpsURLConnection connection=connect(url,false);
        try(InputStream input=connection.getInputStream()){
            String data=readMetadata(input,connection.getContentEncoding());
            if(url.contains("/contents/version.json")){
                JSONObject file=new JSONObject(data);
                if(!"base64".equals(file.optString("encoding")))throw new IOException();
                data=new String(Base64.getMimeDecoder().decode(file.getString("content")),StandardCharsets.UTF_8);
            }
            return parseMetadata(data,label);
        } finally {connection.disconnect();}
    }

    // Start with Gitee alone. A slow endpoint must not block all other sources.
    static JSONObject latestMetadata(MetadataReader reader,JSONObject cached,int code,String name,
                                     long budgetMs) throws Exception {
        ExecutorService pool=Executors.newFixedThreadPool(4);
        CompletionService<JSONObject> responses=new ExecutorCompletionService<>(pool);
        long deadline=System.nanoTime()+TimeUnit.MILLISECONDS.toNanos(budgetMs);
        int started=0,finished=0;
        boolean launch=true;
        JSONObject fallback=null;
        try {
            while(finished<SOURCES.length){
                long remaining=deadline-System.nanoTime();
                if(remaining<=0)break;
                if(launch&&started<SOURCES.length){
                    String[] source=SOURCES[started++];
                    responses.submit(()->reader.read(source[0],source[1]));
                }
                long wait=started<SOURCES.length?Math.min(remaining,TimeUnit.MILLISECONDS.toNanos(300)):remaining;
                Future<JSONObject> completed=responses.poll(wait,TimeUnit.NANOSECONDS);
                launch=true;
                if(completed==null)continue;
                finished++;
                JSONObject result;
                try {result=completed.get();}
                catch(ExecutionException unavailable){continue;}
                String version=result.optString("versionName");
                if(cached!=null&&version.equals(cached.optString("versionName"))
                    &&!cached.optString("sha256").isEmpty()&&result.optString("sha256").isEmpty()){
                    result.put("sha256",cached.getString("sha256")).put("apkSize",cached.optLong("apkSize"))
                        .put("versionCode",cached.optInt("versionCode"));
                }
                int remoteCode=result.optInt("versionCode");
                if(cached!=null&&isNewer(remoteCode,version,cached.optInt("versionCode"),cached.optString("versionName")))continue;
                boolean primary=result.optString("source").startsWith("Gitee 国内");
                if(primary||isNewer(code,name,remoteCode,version))return result;
                // Give the primary source time to beat a stale but reachable mirror.
                if(fallback==null||isNewer(fallback.optInt("versionCode"),fallback.optString("versionName"),remoteCode,version)){
                    fallback=result;
                }
                deadline=Math.min(deadline,System.nanoTime()+TimeUnit.MILLISECONDS.toNanos(650));
                launch=false;
            }
            if(fallback!=null)return fallback;
            throw new Failure("暂时无法取得更新信息，请检查网络后重新检查。");
        } finally {pool.shutdownNow();}
    }

    private JSONObject check() throws Exception {
        synchronized(this){
            if(checking||busy())return status();
            checking=true;
        }
        try {
            JSONObject found=latestMetadata(AppUpdater::fetchMetadata,meta,installed.versionCode,installed.versionName,5500);
            SimpleDateFormat format=new SimpleDateFormat("yyyy-MM-dd HH:mm",Locale.ROOT);
            format.setTimeZone(TimeZone.getTimeZone("Asia/Shanghai"));
            synchronized(this){
                meta=found;
                prefs.edit().putString("lastCheckedAt",format.format(new Date()))
                    .putLong("checkedAtMs",System.currentTimeMillis()).putString("metadata",meta.toString()).apply();
                publish("idle","",0,0);
                restoreVerifiedDownload();
            }
        } finally {synchronized(this){checking=false;}}
        return status();
    }

    @SuppressWarnings("deprecation")
    private void verifyArchive(File file,JSONObject expected) throws Exception {
        PackageManager manager=context.getPackageManager();
        PackageInfo archive=manager.getPackageArchiveInfo(file.getAbsolutePath(),PackageManager.GET_SIGNATURES);
        PackageInfo local=manager.getPackageInfo(context.getPackageName(),PackageManager.GET_SIGNATURES);
        if(archive==null||!context.getPackageName().equals(archive.packageName)
            ||!expected.getString("versionName").equals(archive.versionName)||archive.versionCode<=local.versionCode
            ||(expected.optInt("versionCode")>0&&archive.versionCode!=expected.optInt("versionCode"))
            ||archive.signatures==null||archive.signatures.length==0||!Arrays.equals(local.signatures,archive.signatures))
            throw new IOException();
    }

    private synchronized JSONObject download() throws Exception {
        if(checking||!available())throw new Failure("请先检查是否有新版本。");
        if(inspectCache)restoreVerifiedDownload();
        if(busy()||"ready".equals(phase))return status();
        JSONObject selected=meta;
        publish("downloading","",0,selected.optLong("apkSize"));
        downloader.execute(()->{
            File temp=null;
            try {
                File apk=target(selected), folder=apk.getParentFile();
                if(!folder.isDirectory()&&!folder.mkdirs())throw new IOException();
                temp=new File(folder,"pending.apk");
                temp.delete();
                String url=downloadFirst(selected,temp,AppUpdater::openApk,this::publish,file->verifyArchive(file,selected));
                Files.move(temp.toPath(),apk.toPath(),StandardCopyOption.ATOMIC_MOVE,StandardCopyOption.REPLACE_EXISTING);
                File[] old=folder.listFiles();
                if(old!=null)for(File file:old)
                    if(file.getName().matches("qilu-[A-Za-z0-9._-]{1,32}\\.apk")&&!file.equals(apk))file.delete();
                publish("ready",url,apk.length(),apk.length());
            } catch(Exception failed){
                if(temp!=null)temp.delete();
                synchronized(this){
                    phase="error";
                    error=failed instanceof Failure?failed.getMessage():"下载失败，请检查网络和可用存储空间后重试。";
                }
            }
        });
        return status();
    }

    private synchronized JSONObject install() throws Exception {
        if(checking||!available()||!"ready".equals(phase))throw new Failure("请先下载更新。");
        File apk=target(meta);
        try {
            verifyFile(apk,meta);
            verifyArchive(apk,meta);
        } catch(Exception invalid){
            apk.delete();
            phase="error";
            error="安装包校验失败，请重新下载。";
            return status();
        }
        if(!context.getPackageManager().canRequestPackageInstalls()){
            context.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:"+context.getPackageName())).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            return new JSONObject().put("needsPermission",true).put("message","请允许「栖麓」安装应用更新，授权后返回点击安装即可。");
        }
        Uri uri=Uri.parse("content://"+UpdateApkProvider.AUTHORITY+"/"+apk.getName());
        context.startActivity(new Intent(Intent.ACTION_VIEW).setDataAndType(uri,UpdateApkProvider.TYPE)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_ACTIVITY_NEW_TASK));
        return new JSONObject().put("launched",true);
    }

    private synchronized JSONObject open(String destination) throws Exception {
        if(!available())throw new Failure("请先检查更新。");
        String tag="v"+meta.getString("versionName"), url;
        switch(destination){
            case "gitee":url=GITEE+"tag/"+tag;break;
            case "github":url=GITHUB+"tag/"+tag;break;
            case "fast":
                String original=meta.getString("apkUrl");
                if(!original.startsWith(GITHUB+"download/")||!apkLink(original))throw new Failure("暂无加速链接。");
                url=FAST+original;
                break;
            default:throw new Failure("无效的更新链接。");
        }
        context.startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        return new JSONObject().put("opened",true);
    }

    JSONObject request(String route,JSONObject input) throws Exception {
        switch(route){
            case "update_status":return status();
            case "update_check":return check();
            case "update_download":return download();
            case "update_install":return install();
            case "update_open_url":return open(input.optString("target"));
            default:throw new Failure("未知的更新请求。");
        }
    }
}

package cn.suyan.inbox;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.*;
import java.util.zip.GZIPOutputStream;
import javax.xml.parsers.DocumentBuilderFactory;
import org.json.JSONArray;
import org.json.JSONObject;
import org.w3c.dom.Document;
import org.w3c.dom.Element;

public final class QiluV102Test {
    private static int checks;
    private static final String REPO="suyan080515/qilu/releases/download/v1.0.2/";
    private static final String GITEE="https://gitee.com/serenitysuyan515/qilu/releases/download/v1.0.2/v1.0.2.apk";
    private static final String GITHUB="https://github.com/"+REPO+"v1.0.2.apk";
    private static final String DIRECT="https://foruda.gitee.com/download/first.apk";

    private static void check(boolean value){
        if(!value)throw new AssertionError("check "+(checks+1));
        checks++;
    }
    private static void manifest() throws Exception {
        Path root=Paths.get(System.getProperty("qilu.project","android-inbox"));
        Document doc=DocumentBuilderFactory.newInstance().newDocumentBuilder().parse(root.resolve("AndroidManifest.xml").toFile());
        Element manifest=doc.getDocumentElement();
        check("37".equals(manifest.getAttribute("android:versionCode")));
        check("1.0.2".equals(manifest.getAttribute("android:versionName")));
        boolean permission=false,provider=false;
        for(int i=0;i<doc.getElementsByTagName("uses-permission").getLength();i++){
            Element e=(Element)doc.getElementsByTagName("uses-permission").item(i);
            if("android.permission.REQUEST_INSTALL_PACKAGES".equals(e.getAttribute("android:name")))permission=true;
        }
        for(int i=0;i<doc.getElementsByTagName("provider").getLength();i++){
            Element e=(Element)doc.getElementsByTagName("provider").item(i);
            if(UpdateApkProvider.AUTHORITY.equals(e.getAttribute("android:authorities")))
                provider="false".equals(e.getAttribute("android:exported"))&&"true".equals(e.getAttribute("android:grantUriPermissions"));
        }
        check(permission&&provider);
        String main=new String(Files.readAllBytes(root.resolve("src/cn/suyan/inbox/MainActivity.java")),StandardCharsets.UTF_8);
        check(main.contains("setAllowContentAccess(true)")&&main.contains("setAllowFileAccess(false)")
            &&main.contains("setAllowFileAccessFromFileURLs(false)")&&main.contains("setAllowUniversalAccessFromFileURLs(false)"));
        check(main.contains("grantUriPermission(resolveInfo.activityInfo.packageName,cameraOutput,")
            &&main.contains("Bitmap.CompressFormat.JPEG,92,output"));
        String result=main.substring(main.indexOf("if(request==PICK"),main.indexOf("if(request==EXPRESS_AUTH"));
        check(result.contains("revokeUriPermission(cameraOutput,Intent.FLAG_GRANT_WRITE_URI_PERMISSION)")
            &&!result.contains("FLAG_GRANT_READ_URI_PERMISSION")&&result.contains("chooser.onReceiveValue(selection)"));
        check(main.contains("clearScanPhoto(false)")&&main.contains("clearScanPhoto(true)"));
        String updater=new String(Files.readAllBytes(root.resolve("src/cn/suyan/inbox/AppUpdater.java")),StandardCharsets.UTF_8);
        check(updater.contains("new File(new File(context.getCacheDir(),\"updates\"),\"pending.apk\").delete()"));
    }

    private static void laundry() throws Exception {
        String code="760401260802004062";
        String modern="https://q.ujing.com.cn/ucqrc/index.html?cd="+code;
        String old="http://q.ujing.com.cn/6d/index.html?cd="+code;
        check(UJingClient.validWasherQr(modern));
        check(UJingClient.validWasherQr("https://q.ujing.com.cn/ucqrc/index.html?cd=760401260802003941"));
        check(UJingClient.candidateWasherQrs(code).equals(Arrays.asList(modern,old)));
        check(UJingClient.candidateWasherQrs(modern+"&mode=w").equals(Arrays.asList(modern+"&mode=w",old)));
        check(UJingClient.candidateWasherQrs(old).equals(Arrays.asList(old,modern)));
        check(UJingClient.candidateWasherQrs("https://invalid.test/").isEmpty());
        List<String> links=UJingClient.alipayLaunchUrls(modern);
        check(links.get(0).contains("appId=2021002174638299&page=pages/home/home&query=qrCode%3Dhttps%253A"));
        check(links.get(1).contains("saId=10000007")&&links.get(2).contains("appId=10000007"));
        check(UJingClient.alipayLaunchUrls(old).get(0).contains("saId=10000007"));
        check(UJingClient.alipayLaunchUrls("https://q.ujing.com.cn.invalid.test/").isEmpty());
        JSONObject inside=new JSONObject().put("equipmentId","E7").put("washerNo","17")
            .put("store",new JSONObject().put("id","S8").put("name","一层"));
        JSONObject parsed=UJingClient.machine(new JSONObject().put("result",new JSONObject().put("deviceInfo",inside)));
        check("E7".equals(parsed.getString("deviceId"))&&"17".equals(parsed.getString("deviceNo")));
        check("S8".equals(parsed.getString("storeId"))&&"一层".equals(parsed.getString("storeName")));
        check("M".equals(UJingClient.machine(new JSONObject().put("washer",new JSONObject().put("machineId","M"))).getString("deviceId")));
        List<String> attempts=new ArrayList<>();
        JSONObject fallback=UJingClient.scanWasher(modern,"",true,(qr,app)->{
            attempts.add(app+(qr.equals(modern)?"new":"old"));
            switch(attempts.size()){
                case 1:throw new UJingClient.ApiFailure(400,"unknown");
                case 2:return new JSONObject().put("deviceId","M");
                case 3:throw new UJingClient.HttpFailure(405);
                default:return new JSONObject().put("washer",inside);
            }
        });
        check(attempts.equals(Arrays.asList("BAnew","ZAnew","BAold","ZAold"))&&"S8".equals(fallback.getString("storeId")));
        attempts.clear();
        JSONObject busy=UJingClient.scanWasher(old,"M",false,(qr,app)->{
            attempts.add(app);throw new UJingClient.ApiFailure(400,"使用中");
        });
        check(attempts.size()==1&&!busy.getBoolean("createOrderEnabled")&&"使用中".equals(busy.getString("reason")));
        check(UJingClient.scanWasher(modern,"",false,(qr,app)->new JSONObject()).optString("deviceId").isEmpty());
    }

    private static void updates() throws Exception {
        check(AppUpdater.isNewer(36,"2.0.0",37,"1.0.2"));
        check(!AppUpdater.isNewer(37,"1.0.2",37,"1.2.0"));
        check(AppUpdater.isNewer(37,"1.0.9",0,"1.0.10"));
        check(!AppUpdater.isNewer(37,"1.1.1",0,"1.0.11"));
        check(!AppUpdater.isNewer(37,"1.0.2",0,"../../bad"));
        JSONObject custom=new JSONObject().put("versionName","1.0.2").put("versionCode",37).put("apkUrl",GITHUB)
            .put("giteeApkUrl",GITEE).put("notes",new JSONArray().put("甲"))
            .put("directUrls",new JSONArray().put(DIRECT).put(DIRECT).put("http://github.com/file.apk")
                .put("https://user@foruda.gitee.com/test.apk").put("https://evil.invalid/file.apk").put("bad"));
        JSONObject meta=AppUpdater.parseMetadata(custom.toString(),"Gitee");
        check(meta.getInt("versionCode")==37&&"甲".equals(meta.getJSONArray("notes").getString(0)));
        check(AppUpdater.candidateApkUrls(meta).equals(Arrays.asList(DIRECT,GITEE,"https://ghfast.top/"+GITHUB,
            "https://gh-proxy.com/"+GITHUB,GITHUB)));
        check(!AppUpdater.trustedRedirect("http://gitee.com/")&&!AppUpdater.trustedRedirect("https://evil@gitee.com/")
            &&!AppUpdater.trustedRedirect("https://gitee.com.invalid.test/"));
        check(AppUpdater.trustedRedirect("https://objects.githubusercontent.com/a")
            &&AppUpdater.trustedRedirect("https://foruda.gitee.com/a")&&AppUpdater.trustedRedirect("https://demo.oss-cn-hangzhou.aliyuncs.com/a"));
        for(String link:new String[]{GITEE,GITHUB}){
            JSONObject release=new JSONObject().put("tag_name","v1.0.2").put("body","- 甲\n\n* 乙")
                .put("assets",new JSONArray().put(new JSONObject().put("browser_download_url",link+".txt"))
                    .put(new JSONObject().put("browser_download_url",link).put("size",123)));
            JSONObject parsed=AppUpdater.parseMetadata(release.toString(),link.equals(GITEE)?"Gitee":"GitHub");
            check(parsed.getInt("versionCode")==0&&parsed.getString("versionName").equals("1.0.2"));
            check(parsed.getInt("apkSize")==123&&parsed.getJSONArray("notes").getString(1).equals("乙"));
            check(parsed.getString(link.equals(GITEE)?"giteeApkUrl":"apkUrl").equals(link));
        }
        ByteArrayOutputStream bytes=new ByteArrayOutputStream();
        try(GZIPOutputStream gzip=new GZIPOutputStream(bytes)){gzip.write(custom.toString().getBytes(StandardCharsets.UTF_8));}
        for(String encoding:new String[]{null,"gzip","GZip"})
            check(custom.toString().equals(AppUpdater.readMetadata(new ByteArrayInputStream(bytes.toByteArray()),encoding)));
        try {AppUpdater.parseMetadata(custom.put("sha256","wrong").toString(),"bad");throw new AssertionError();}
        catch(IOException invalid){checks++;}
        Path base=Files.createTempDirectory("qilu-download");
        File file=base.resolve("pending.apk").toFile();
        try {
            check(UpdateApkProvider.resolve(base.toFile(),"qilu-1.0.2.apk").getParentFile().getName().equals("updates"));
            for(String name:new String[]{"../qilu-1.apk","qilu-../bad.apk","sub/qilu-1.apk","qilu-a%2fb.apk","file.apk","qilu-1.zip"}){
                try {UpdateApkProvider.resolve(base.toFile(),name);throw new AssertionError();}
                catch(IOException invalid){checks++;}
            }
            byte[] good={'P','K',3,4,1,2},bad={'P','K',3,4,2,1};
            Files.write(file.toPath(),good);
            meta.put("sha256",AppUpdater.checksum(file)).put("apkSize",good.length);
            AppUpdater.verifyFile(file,meta);
            Files.delete(file.toPath());
            List<String> opened=Collections.synchronizedList(new ArrayList<>());
            String used=AppUpdater.downloadFirst(meta,file,url->{
                opened.add(url);
                if(url.equals(DIRECT))throw new IOException("404");
                if(url.equals(GITEE))return new ByteArrayInputStream("<html>".getBytes(StandardCharsets.UTF_8));
                return new ByteArrayInputStream(url.startsWith("https://ghfast.top/")?bad:good);
            },(phase,url,done,total)->{},apk->check(Arrays.equals(good,Files.readAllBytes(apk.toPath()))));
            check(used.equals("https://gh-proxy.com/"+GITHUB)&&opened.size()==4);
            check(Arrays.equals(Files.readAllBytes(file.toPath()),good));
            try {
                AppUpdater.downloadFirst(meta,file,url->new ByteArrayInputStream(bad),(p,u,d,t)->{},apk->{throw new AssertionError();});
                throw new AssertionError();
            }catch(AppUpdater.Failure rejected){check(!file.exists());}
        } finally {Files.deleteIfExists(file.toPath());Files.delete(base);}
    }
    private static void updateLatency() throws Exception {
        List<String> calls=Collections.synchronizedList(new ArrayList<>());
        JSONObject latest=new JSONObject().put("versionName","1.0.2").put("versionCode",37).put("source","Gitee 国内源");
        JSONObject old=new JSONObject().put("versionName","1.0.1").put("versionCode",36).put("source","Gitee 国内源");
        check(AppUpdater.latestMetadata((label,url)->{
            calls.add(url);
            return latest;
        },null,37,"1.0.2",2000)==latest);
        check(calls.equals(Collections.singletonList("https://gitee.com/api/v5/repos/serenitysuyan515/qilu/contents/version.json?ref=main")));
        long start=System.nanoTime();
        check(AppUpdater.latestMetadata((label,url)->{
            if(url.contains("/contents/"))Thread.sleep(5000);
            if(url.contains("/raw/main/"))return latest;
            throw new IOException();
        },null,37,"1.0.2",1800)==latest);
        check((System.nanoTime()-start)/1000000<1800);
        check(AppUpdater.latestMetadata((label,url)->url.contains("/contents/")?old:latest,
            latest,37,"1.0.2",2000)==latest);
        try {
            AppUpdater.latestMetadata((label,url)->{Thread.sleep(5000);return latest;},null,37,"1.0.2",100);
            throw new AssertionError();
        } catch(AppUpdater.Failure expected){check(true);}
    }

    public static void main(String[] args) throws Exception {
        manifest();
        laundry();
        updates();
        updateLatency();
        System.out.println("QiluV102Test PASS ("+checks+" checks)");
    }
}

package cn.suyan.inbox;

import java.io.*;
import java.net.*;
import java.security.cert.Certificate;
import javax.net.ssl.HttpsURLConnection;

public final class QiluV0101Test {
    static int checks,requests;
    static void check(boolean value){
        if(!value)throw new AssertionError(checks+1);
        checks++;
    }
    static void reject(String target,int code,int hops){
        try{
            EamsDownload.redirect(AcademicPortal.URL,target,code,hops);
            throw new AssertionError("unsafe redirect");
        }catch(IOException expected){checks++;}
    }
    public static void main(String[] args)throws Exception{
        String home=AcademicPortal.EAMS_HOME_URL;
        check(AcademicPortal.academicEntry("courses").equals(AcademicPortal.MOBILE_LOGIN));
        check(home.endsWith("/eams/homeExt.action"));
        check(PortalBar.reviewLabel(0).equals("核对"));
        check(PortalBar.reviewLabel(3).equals("核对(3周)"));
        check(PortalBar.reviewLabel(52).equals("核对(52周)"));
        check(PortalBar.WEEK_BUTTON.equals("读本周"));
        for(int width:new int[]{320,360}){
            // Upper bound at default font scale, treating each glyph as one em.
            int buttons=13*(1+PortalBar.WEEK_BUTTON.length()+PortalBar.reviewLabel(52).length());
            int padding=13+4+16+6*PortalBar.courseInset(width);
            check(buttons+padding+21+10*AcademicPortal.COURSE_TITLE.length()<=width);
        }
        check(AcademicPortal.COURSE_TITLE.equals("同步本学期课表"));
        for(int code:new int[]{302,303,307})
            check(EamsDownload.redirect(home,"file.xlsx",code,1).equals(AcademicPortal.URL+"file.xlsx"));
        reject("//other.hunnu.edu.cn/export",302,0);
        reject("/eams/login.action",303,0);
        reject("/cas/login",307,1);
        reject("/eams/%6cogin",302,0);
        reject("/file",302,2);
        reject("/file",301,0);
        reject("http://jwglnew.hunnu.edu.cn/a",302,0);
        reject("https://jwglnew.hunnu.edu.cn:444/a",307,0);
        URL.setURLStreamHandlerFactory(protocol->!"https".equals(protocol)?null:new URLStreamHandler(){
            protected URLConnection openConnection(URL url){
                requests++;
                return new HttpsURLConnection(url){
                    public int getResponseCode(){return requests==1?302:requests==2?307:200;}
                    public String getHeaderField(String name){return "Location".equals(name)?"/eams/part"+requests:null;}
                    public InputStream getInputStream(){return new ByteArrayInputStream(new byte[]{80,75,3,4});}
                    public void connect(){}
                    public void disconnect(){}
                    public boolean usingProxy(){return false;}
                    public String getCipherSuite(){return "";}
                    public Certificate[] getLocalCertificates(){return null;}
                    public Certificate[] getServerCertificates(){return null;}
                };
            }
        });
        check(EamsDownload.valid(EamsDownload.read(home,null,"test")));
        check(requests==3);
        System.out.println("QiluV0101Test: "+checks+" checks passed");
    }
}

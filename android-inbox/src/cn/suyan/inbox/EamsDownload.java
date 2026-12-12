package cn.suyan.inbox;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.URL;
import javax.net.ssl.HttpsURLConnection;

final class EamsDownload {
    static final int MAX=5*1024*1024;

    static boolean sameOrigin(String address){
        if(!CampusValues.schoolPage(address))return false;
        URI url=URI.create(address);
        return "https".equals(url.getScheme())&&"jwglnew.hunnu.edu.cn".equals(url.getHost());
    }

    static boolean excel(String url,String disposition,String mime){
        return sameOrigin(url)&&((URI.create(url).getPath()+" "+disposition).matches("(?is).*\\.xlsx?\\b.*")
            ||String.valueOf(mime).matches("(?i)application/(vnd\\.ms-excel|vnd\\.openxmlformats-officedocument\\.spreadsheetml\\.sheet)(;.*)?"));
    }

    static boolean valid(byte[] bytes){
        return bytes.length>=4&&bytes.length<=MAX&&
            (bytes[0]==0x50&&bytes[1]==0x4b&&bytes[2]==3&&bytes[3]==4
            ||bytes[0]==(byte)0xd0&&bytes[1]==(byte)0xcf&&bytes[2]==0x11&&bytes[3]==(byte)0xe0);
    }

    static byte[] read(String url,String cookie,String agent)throws IOException{
        return read(url,cookie,agent,0);
    }

    static String redirect(String url,String location,int status,int hops)throws IOException{
        if(hops>=2||!sameOrigin(url)||location==null||location.trim().isEmpty()||
            (status!=302&&status!=303&&status!=307))throw new IOException();
        try{
            URI next=URI.create(url).resolve(location);
            if(!sameOrigin(next.toString())||next.getPath().matches("(?i).*(login|oauth|/cas\\b|/sso\\b|%|\\\\).*")
                ||next.getFragment()!=null)throw new IOException();
            return next.toString();
        }catch(IllegalArgumentException invalid){throw new IOException(invalid);}
    }

    private static byte[] read(String url,String cookie,String agent,int hops)throws IOException{
        if(!sameOrigin(url))throw new IOException();
        HttpsURLConnection connection=(HttpsURLConnection)new URL(url).openConnection();
        try{
            connection.setInstanceFollowRedirects(false);
            connection.setUseCaches(false);
            connection.setConnectTimeout(10000);
            connection.setReadTimeout(20000);
            if(cookie!=null)connection.setRequestProperty("Cookie",cookie);
            connection.setRequestProperty("User-Agent",agent);
            int status=connection.getResponseCode();
            if(status!=200){
                String next=redirect(url,connection.getHeaderField("Location"),status,hops);
                connection.disconnect();
                return read(next,cookie,agent,hops+1);
            }
            if(connection.getContentLengthLong()>MAX||
                String.valueOf(connection.getContentType()).toLowerCase(java.util.Locale.ROOT).contains("html"))throw new IOException();
            try(InputStream in=connection.getInputStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){
                byte[] buffer=new byte[16384];
                for(int n;(n=in.read(buffer))!=-1;){
                    if(out.size()+n>MAX)throw new IOException();
                    out.write(buffer,0,n);
                }
                byte[] bytes=out.toByteArray();
                if(!valid(bytes))throw new IOException();
                return bytes;
            }
        }finally{connection.disconnect();}
    }
}

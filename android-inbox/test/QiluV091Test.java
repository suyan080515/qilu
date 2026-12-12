package cn.suyan.inbox;

import org.json.JSONObject;

public final class QiluV091Test {
    private static int checks;

    private static void verify(boolean condition) {
        checks++;
        if(!condition)throw new AssertionError("Qilu v0.9.1 fixture check "+checks+" failed");
    }

    public static void main(String[] args) throws Exception {
        String ascii=new String(new char[210000]).replace('\0','x');
        String utf8=new String(new char[200000]).replace('\0','课');
        verify(AcademicPortal.decodeCapture(JSONObject.quote("{\"text\":\""+ascii+"\"}"))!=null);
        verify(AcademicPortal.decodeCapture(JSONObject.quote("{\"text\":\""+utf8.substring(8)+"\"}"))!=null);
        verify(AcademicPortal.decodeCapture(JSONObject.quote("{\"text\":\""+utf8+"\"}"))==null);
        verify(AcademicPortal.decodeCapture(null)==null);
        verify(AcademicPortal.decodeCapture("{}")==null);
        JSONObject progress=new JSONObject("{\"fullWeeks\":true,\"autoProgress\":{\"running\":true,\"week\":7,\"total\":16}}");
        verify(AcademicPortal.semesterProgress(progress).equals("正在自动读取本学期课表（第 7 / 16 周）…"));
        verify(!AcademicPortal.semesterComplete(progress));
        verify(AcademicPortal.semesterComplete(new JSONObject("{\"semesterComplete\":true}")));
        verify(AcademicPortal.semesterComplete(new JSONObject("{\"fullWeeks\":true,\"autoProgress\":{\"running\":false}}")));
        verify(!AcademicPortal.semesterComplete(new JSONObject("{\"manualWeeks\":true}")));
        System.out.println("QiluV091Test PASS ("+checks+" checks)");
    }
}

package cn.suyan.inbox;

public final class QiluV0100Test {
    private static int checks;
    private static void check(boolean ok){
        if(!ok)throw new AssertionError(checks+1);
        checks++;
    }
    public static void main(String[] args){
        String base=AcademicPortal.URL;
        check(AcademicPortal.academicEntry("courses").equals(AcademicPortal.MOBILE_LOGIN));
        check(AcademicPortal.academicEntry("grades").equals(AcademicPortal.MOBILE_LOGIN));
        check(AcademicPortal.academicEntry("exams").equals(AcademicPortal.MOBILE_LOGIN));
        for(String path:new String[]{"homeExt","home","index"})check(AcademicPortal.eamsHome(base+path+".action"));
        check(!AcademicPortal.eamsHome(base.replace("https","http")+"home.action"));
        check(!AcademicPortal.eamsHome(base+"courseTableForStd.action"));
        check(!EamsDownload.sameOrigin("https://other.hunnu.edu.cn/a.xls"));
        check(!EamsDownload.sameOrigin(base.replace("https","http")));
        check(!EamsDownload.sameOrigin(base.replace(".cn/",".cn:444/")));
        check(!EamsDownload.sameOrigin(base.replace("jwglnew","a@jwglnew")));
        check(EamsDownload.excel(base+"a.xlsx",null,null));
        check(EamsDownload.excel(base,"attachment; filename=test.xls",null));
        check(EamsDownload.excel(base,null,"application/vnd.ms-excel"));
        check(!EamsDownload.valid("<html>".getBytes()));
        check(EamsDownload.valid(new byte[]{80,75,3,4}));
        check(EamsDownload.valid(new byte[]{-48,-49,17,-32}));
        byte[] large=new byte[EamsDownload.MAX+1];
        large[0]=80;large[1]=75;large[2]=3;large[3]=4;
        check(!EamsDownload.valid(large));
        System.out.println("QiluV0100Test: "+checks+" checks passed");
    }
}

package cn.suyan.inbox;

import java.util.Objects;

public final class CampusValuesTest {
    private static void check(Object expected,Object actual) {
        if(!Objects.equals(expected,actual)) throw new AssertionError("expected="+expected+", actual="+actual);
    }
    public static void main(String[] args) {
        check(true,CampusValues.schoolPage("http://jwglnew.hunnu.edu.cn:80/eams/query"));
        check(true,CampusValues.schoolPage("https://hunnu.edu.cn/"));
        check(true,CampusValues.schoolPage("HTTPS://LOGIN.HUNNU.EDU.CN:443/"));
        check(false,CampusValues.schoolPage("https://hunnu.edu.cn.example.com/"));
        check(false,CampusValues.schoolPage("https://user@hunnu.edu.cn/"));
        check(false,CampusValues.schoolPage("http://hunnu.edu.cn:443/"));
        check(false,CampusValues.schoolPage("file:///hunnu.edu.cn"));
        check(48.6,CampusValues.electricityUnits("房间 412\n剩余电量\n48.6 度\n"));
        check(12.5,CampusValues.electricityAmount("电费余额：¥12.50 元"));
        check(null,CampusValues.electricityUnits("房屋 412\n充值：100 元"));
        check(null,CampusValues.electricityUnits("历史用电 123 度"));
        check(48.6,CampusValues.electricityUnits("剩余电量（kWh）：48.6"));
        check(-50.0,CampusValues.electricityAmount("电费余额：-50 元"));
        check(-2.67,CampusValues.electricityAmount("电费余额（元）：−2.67"));
        String usage="总用量 36.81\n日期 20261210 | 用量 3.16\n日期 2026/12/09 | 用电量 2.98\n日期 2026-02-30 | 用量 5\n日期 2026-12-10｜用量 3.17";
        check(36.81,CampusValues.electricityTotal(usage));
        check(2,CampusValues.electricityUsage(usage).size());
        check(3.17,CampusValues.electricityUsage(usage).get("2026-12-10"));
        check(2.98,CampusValues.electricityUsage(usage).get("2026-12-09"));
        System.out.println("CampusValuesTest PASS (18 checks)");
    }
}

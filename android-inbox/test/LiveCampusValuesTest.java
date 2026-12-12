package cn.suyan.inbox;

public final class LiveCampusValuesTest {
    private static void check(boolean ok) {
        if(!ok) throw new AssertionError();
    }
    public static void main(String[] args) {
        check("[{}]".equals(LiveCampusValues.decodeBusiness("W3t9XQ==")));
        check("空闲".equals(LiveCampusValues.decodeBusiness("56m66Zey")));
        check(LiveCampusValues.validBitmap("0100101001010"));
        check(!LiveCampusValues.validBitmap("0100101001020"));
        check(!LiveCampusValues.validBitmap("000"));
        check(LiveCampusValues.validCoordinates(28.1895,113.0645));
        check(!LiveCampusValues.validCoordinates(91,113.0645));
        check(!LiveCampusValues.validCoordinates(Double.NaN,113.0645));
        check(LiveCampusValues.validDeviceCode("1A-2510"));
        check(!LiveCampusValues.validDeviceCode("https://example.test/?cd=1A"));
        check(LiveCampusValues.retryableLoginCode(401));
        check(LiveCampusValues.retryableLoginCode(1002));
        check(!LiveCampusValues.retryableLoginCode(429));
        System.out.println("LiveCampusValuesTest PASS (13 checks)");
    }
}

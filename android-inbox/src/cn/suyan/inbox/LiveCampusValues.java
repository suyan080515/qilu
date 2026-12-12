package cn.suyan.inbox;

import java.nio.charset.StandardCharsets;
import java.util.Base64;

final class LiveCampusValues {
    private LiveCampusValues() {}

    static String decodeBusiness(String encoded) {
        return new String(Base64.getDecoder().decode(encoded.replaceAll("\\s","")),StandardCharsets.UTF_8);
    }

    static boolean validBitmap(String value) {
        return value!=null&&value.matches("[01]{13}");
    }

    static boolean validCoordinates(double lat,double lng) {
        return Double.isFinite(lat)&&Double.isFinite(lng)&&Math.abs(lat)<=90&&Math.abs(lng)<=180;
    }

    static boolean validDeviceCode(String value) {
        return value!=null&&value.matches("[A-Za-z0-9_-]{1,80}");
    }

    static boolean retryableLoginCode(int code) {
        return code==400||code==401||code==405||code==415||code==422||code==1002;
    }
}

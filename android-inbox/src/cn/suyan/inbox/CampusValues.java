package cn.suyan.inbox;

import java.net.URI;
import java.net.URISyntaxException;
import java.util.Locale;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.text.Normalizer;
import java.util.Map;
import java.util.TreeMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

final class CampusValues {
    private static final Pattern UNITS=Pattern.compile(
        "(?:剩余电量|剩余度数|可用电量|用电余额|电量余额|电量剩余|当前余电|余电量)[^\\d\\-−]{0,20}(\\d{1,7}(?:\\.\\d{1,3})?)\\s*(?:度|kWh|千瓦时)",Pattern.CASE_INSENSITIVE);
    private static final Pattern UNITS_BEFORE=Pattern.compile(
        "(?:剩余电量|剩余度数|可用电量|用电余额|电量余额|当前余电|余电量)\\s*[（(]\\s*(?:度|kWh|千瓦时)\\s*[）)]\\s*[:：]?\\s*(\\d{1,7}(?:\\.\\d{1,3})?)(?![\\d.])",Pattern.CASE_INSENSITIVE);
    private static final String BALANCE="(?:剩余金额|当前余额|金额余额|账户余额|电费余额|可用余额|余额)";
    private static final Pattern AMOUNT=Pattern.compile(
        BALANCE+"\\s*(?:\\(\\s*元\\s*\\))?\\s*[:：]?\\s*([−-]?)\\s*[¥￥]?\\s*([−-]?\\d{1,7}(?:\\.\\d{1,2})?)\\s*元");
    private static final Pattern AMOUNT_BEFORE=Pattern.compile(
        BALANCE+"\\s*\\(\\s*元\\s*\\)\\s*[:：]?\\s*([−-]?\\d{1,7}(?:\\.\\d{1,2})?)(?![\\d.])");
    private static final Pattern DAILY=Pattern.compile(
        "日期\\s*[:：]?\\s*(\\d{4})[-/]?(\\d{2})[-/]?(\\d{2})\\s*\\|?\\s*(?:每日用量|用电量|用量)\\s*[:：]?\\s*(\\d{1,7}(?:\\.\\d{1,4})?)(?![\\d.])");
    private static final Pattern TOTAL=Pattern.compile("总(?:用量|用电量)\\s*[:：]?\\s*(\\d{1,7}(?:\\.\\d{1,4})?)(?![\\d.])");
    private CampusValues() {}

    static boolean schoolPage(String address) {
        if(address==null) return false;
        try {
            URI url=new URI(address);
            String host=url.getHost();
            boolean secure="https".equalsIgnoreCase(url.getScheme());
            if((!secure&&!"http".equalsIgnoreCase(url.getScheme()))||host==null||url.getRawUserInfo()!=null) return false;
            host=host.toLowerCase(Locale.ROOT);
            return (host.equals("hunnu.edu.cn")||host.endsWith(".hunnu.edu.cn"))
                && (url.getPort()==-1||url.getPort()==(secure?443:80));
        } catch(URISyntaxException invalid) {return false;}
    }

    static Double electricityUnits(String text) {
        Double units=value(text,UNITS);
        return units!=null?units:value(text,UNITS_BEFORE);
    }
    static Double electricityAmount(String text) {
        String normalized=Normalizer.normalize(text,Normalizer.Form.NFKC);
        Matcher trailing=AMOUNT.matcher(normalized), leading=AMOUNT_BEFORE.matcher(normalized);
        String amount=trailing.find()?trailing.group(1)+trailing.group(2):leading.find()?leading.group(1):null;
        if(amount==null)return null;
        try{return Double.valueOf(amount.replace('−','-'));}catch(NumberFormatException invalid){return null;}
    }
    static Double electricityTotal(String text) {return value(Normalizer.normalize(text,Normalizer.Form.NFKC),TOTAL);}
    static Map<String,Double> electricityUsage(String text) {
        Map<String,Double> rows=new TreeMap<>();
        Matcher matcher=DAILY.matcher(Normalizer.normalize(text,Normalizer.Form.NFKC));
        while(matcher.find()) {
            try {
                String date=LocalDate.parse(matcher.group(1)+"-"+matcher.group(2)+"-"+matcher.group(3)).toString();
                rows.put(date,Double.valueOf(matcher.group(4)));
            }catch(DateTimeParseException ignored){}
        }
        return rows;
    }

    private static Double value(String text,Pattern format) {
        Matcher match=format.matcher(text.replaceAll("\\s+"," "));
        return match.find()?Double.valueOf(match.group(1)):null;
    }
}

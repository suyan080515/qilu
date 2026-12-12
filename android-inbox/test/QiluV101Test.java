package cn.suyan.inbox;

import java.nio.file.Paths;
import javax.xml.parsers.DocumentBuilderFactory;
import org.json.JSONObject;
import org.w3c.dom.Element;
import static cn.suyan.inbox.AssistantConnection.*;

public class QiluV101Test {
    private static void check(boolean ok) { if (!ok) throw new AssertionError(); }

    public static void main(String[] args) throws Exception {
        Element manifest = DocumentBuilderFactory.newInstance().newDocumentBuilder()
            .parse(Paths.get(System.getProperty("qilu.project"), "AndroidManifest.xml").toFile())
            .getDocumentElement();
        check("36".equals(manifest.getAttribute("android:versionCode")));
        check("1.0.1".equals(manifest.getAttribute("android:versionName")));
        for (String value : new String[]{null, "", "unknown", "HUNNU", "deepseek"}) {
            check("deepseek".equals(normalizeProvider(value)));
        }
        check("hunnu".equals(normalizeProvider("hunnu")));
        check("DeepSeek 官方接口".equals(providerLabel("deepseek")));
        check("湖南师大开物接口".equals(providerLabel("hunnu")));
        check("https://api.deepseek.com/chat/completions".equals(endpointFor("deepseek")));
        check("https://models.hunnu.edu.cn/standard/v1/chat/completions".equals(endpointFor("hunnu")));
        check(supportsWordUpload("deepseek") && !supportsWordUpload("hunnu"));
        String part = new String(new char[200]).replace('\0','A');
        check(validKey("sk-" + part.substring(0,13)));
        check(validKey("synthetic." + part + "." + part));
        String max = new String(new char[2048]).replace('\0','_');
        check(validKey(max));
        for (String bad : new String[]{null,"",part.substring(0,15),max+"a",part+" ",part+"\n",part+"\r\nX",part+"\0",part+"+",part+":"}) {
            check(!validKey(bad));
        }
        for (String id : new String[]{"deepseek","hunnu"}) {
            JSONObject body=buildRequestBody(id,"sys","input",123);
            boolean official="deepseek".equals(id);
            check((official?"deepseek-flash":"deepseek-v4.1-flash").equals(modelFor(id)));
            check(modelFor(id).equals(body.getString("model")));
            check(body.has("thinking")==official);
            if (official) check("disabled".equals(body.getJSONObject("thinking").getString("type")));
            check(body.getInt("max_tokens")==123);
            check("json_object".equals(body.getJSONObject("response_format").getString("type")));
            check("sys".equals(body.getJSONArray("messages").getJSONObject(0).getString("content")));
            check("input".equals(body.getJSONArray("messages").getJSONObject(1).getString("content")));
        }
        System.out.println("QiluV101Test PASS");
    }
}

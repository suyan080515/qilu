package cn.suyan.inbox;

import java.nio.file.Paths;
import javax.xml.parsers.DocumentBuilderFactory;
import org.w3c.dom.Element;

public class QiluV100Test {
    public static void main(String[] args) throws Exception {
        Element manifest = DocumentBuilderFactory.newInstance().newDocumentBuilder()
            .parse(Paths.get(System.getProperty("qilu.project"), "AndroidManifest.xml").toFile())
            .getDocumentElement();
        if (!"35".equals(manifest.getAttribute("android:versionCode"))
                || !"1.0.0".equals(manifest.getAttribute("android:versionName"))) {
            throw new AssertionError("Expected Qilu 1.0.0 (35)");
        }
        System.out.println("QiluV100Test PASS");
    }
}

package cn.suyan.inbox;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.res.AssetManager;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.UUID;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import javax.net.ssl.HttpsURLConnection;

final class AssistantConnection {
    private static final String ALIAS = "cn.suyan.inbox.assistant";
    static final String PROVIDER_DEEPSEEK = "deepseek";
    static final String PROVIDER_HUNNU = "hunnu";

    static String normalizeProvider(String provider) {
        return PROVIDER_HUNNU.equals(provider) ? PROVIDER_HUNNU : PROVIDER_DEEPSEEK;
    }
    static boolean supportsWordUpload(String provider) { return PROVIDER_DEEPSEEK.equals(normalizeProvider(provider)); }
    static String endpointFor(String provider) {
        return PROVIDER_HUNNU.equals(provider) ? "https://models.hunnu.edu.cn/standard/v1/chat/completions" : ENDPOINT;
    }
    static String modelFor(String provider) { return PROVIDER_HUNNU.equals(provider) ? "deepseek-v4.1-flash" : MODEL; }
    static String providerLabel(String provider) { return PROVIDER_HUNNU.equals(provider) ? "湖南师大开物接口" : "DeepSeek 官方接口"; }
    static boolean validKey(String key) { return key != null && key.matches("[A-Za-z0-9._-]{16,2048}"); }
    String provider() { return normalizeProvider(prefs.getString("provider", PROVIDER_DEEPSEEK)); }
    boolean supportsWordUpload() { return supportsWordUpload(provider()); }

    private static final String ENDPOINT = "https://api.deepseek.com/chat/completions";
    private static final String FILES = "https://api.deepseek.com/files";
    private static final String MODEL = "deepseek-flash";
    private static final String SECRET = "encrypted_key";
    private static final String IV = "iv";
    private static final String PERSONAL_ASSET = "private/assistant.key";
    private static final String PERSONAL_DISABLED = "personal_key_disabled";
    private final SharedPreferences prefs;
    private final AssetManager assets;
    private final boolean personalBuild;

    AssistantConnection(Context context) {
        prefs = context.getSharedPreferences("assistant_connection", Context.MODE_PRIVATE);
        assets = context.getAssets();
        personalBuild = hasPersonalAsset();
    }

    private boolean hasPersonalAsset() {
        try (InputStream in = assets.open(PERSONAL_ASSET)) { return in.read() >= 0; }
        catch (IOException e) { return false; }
    }

    boolean personalBuild() { return personalBuild; }
    boolean configured() { return prefs.contains(SECRET) || personalEnabled(); }

    private boolean personalEnabled() {
        return personalBuild && !prefs.getBoolean(PERSONAL_DISABLED, false);
    }

    private SecretKey keystoreKey(boolean create) throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        SecretKey stored = (SecretKey) store.getKey(ALIAS, null);
        if (stored != null || !create) return stored;
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return generator.generateKey();
    }

    synchronized void save(String key) throws Exception { save(provider(), key); }

    synchronized void save(String provider, String key) throws Exception {
        if (!validKey(key)) throw new IOException();
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, keystoreKey(true));
        String secret = Base64.encodeToString(cipher.doFinal(key.getBytes(StandardCharsets.UTF_8)), Base64.NO_WRAP);
        String iv = Base64.encodeToString(cipher.getIV(), Base64.NO_WRAP);
        if (!prefs.edit().putString("provider", normalizeProvider(provider)).putString(SECRET, secret).putString(IV, iv).commit()) throw new IOException();
    }

    synchronized void clear() {
        prefs.edit().remove(SECRET).remove(IV).remove("provider").putBoolean(PERSONAL_DISABLED, true).apply();
    }

    synchronized void enablePersonal() { prefs.edit().remove(PERSONAL_DISABLED).apply(); }

    synchronized String read() throws Failure {
        if (!configured()) throw new Failure("请先在「夙烟 → 联网设置」填写 API 密钥。");
        try {
            if (!prefs.contains(SECRET)) {
                try (BufferedReader reader = new BufferedReader(new InputStreamReader(assets.open(PERSONAL_ASSET), StandardCharsets.UTF_8))) {
                    String key = reader.readLine();
                    if (!validKey(key)) throw new IOException();
                    return key;
                }
            }
            byte[] iv = Base64.decode(prefs.getString(IV, ""), Base64.NO_WRAP);
            byte[] secret = Base64.decode(prefs.getString(SECRET, ""), Base64.NO_WRAP);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, keystoreKey(false), new GCMParameterSpec(128, iv));
            String key = new String(cipher.doFinal(secret), StandardCharsets.UTF_8);
            if (!validKey(key)) throw new IOException();
            return key;
        } catch (Exception e) {
            throw new Failure("无法读取本机密钥，请到「联网设置」重新填写。");
        }
    }

    void test(String key) throws Failure { test(provider(), key); }

    void test(String provider, String key) throws Failure {
        if (!validKey(key)) throw new Failure("请输入有效的密钥或令牌。");
        request(normalizeProvider(provider), key, "Return exactly the JSON object {\"ok\":true}.", "Connection test only. Return JSON.", 64, 50000);
    }

    JSONObject completeWord(String system, String input, int limit, byte[] document, boolean legacy) throws Failure {
        String key;
        synchronized (this) {
            if (!supportsWordUpload()) throw new Failure("开物接口仅支持 Word 正文，请使用 .docx 重新导入。");
            key = read();
        }
        String fileId = uploadWord(key, document, legacy);
        try {
            JSONArray content = new JSONArray()
                .put(new JSONObject().put("type", "text").put("text", input))
                .put(new JSONObject().put("type", "file").put("file_id", fileId));
            return request(PROVIDER_DEEPSEEK, key, system, content, limit, 50000);
        } catch (Failure e) { throw e; }
        catch (Exception e) { throw new Failure("夙烟未能读取 Word 识别结果，请重试。"); }
        finally { removeUploadedWord(key, fileId); }
    }

    private String uploadWord(String key, byte[] document, boolean legacy) throws Failure {
        String boundary = "inbox-" + UUID.randomUUID();
        String separator = "--" + boundary + "\r\n";
        String filename = legacy ? "document.doc" : "document.docx";
        String media = legacy ? "application/msword" : "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
        byte[] head = (separator + "Content-Disposition: form-data; name=\"purpose\"\r\n\r\nrich_layout_recognition\r\n"
            + separator + "Content-Disposition: form-data; name=\"expires_after[anchor]\"\r\n\r\ncreated_at\r\n"
            + separator + "Content-Disposition: form-data; name=\"expires_after[seconds]\"\r\n\r\n3600\r\n"
            + separator + "Content-Disposition: form-data; name=\"file\"; filename=\"" + filename + "\"\r\n"
            + "Content-Type: " + media + "\r\n\r\n").getBytes(StandardCharsets.UTF_8);
        byte[] tail = ("\r\n--" + boundary + "--\r\n").getBytes(StandardCharsets.UTF_8);
        HttpsURLConnection http = null;
        try {
            http = connect(FILES, key, "POST", 120000);
            http.setRequestProperty("Content-Type", "multipart/form-data; boundary=" + boundary);
            http.setDoOutput(true);
            http.setFixedLengthStreamingMode(head.length + document.length + tail.length);
            try (OutputStream out = http.getOutputStream()) { out.write(head); out.write(document); out.write(tail); }
            int code = http.getResponseCode();
            if (code == 400) throw new Failure("无法解析这个 Word 文件。请确认文件能在 Word 中打开，且没有设置打开密码。");
            if (code == 408 || code == 504) throw new Failure("Word 解析超时，请拆分为较小的文档后重试。");
            if (code < 200 || code >= 300) throw new Failure(messageFor(code));
            String id = readJson(http).getString("id");
            if (!id.matches("file-api-[A-Za-z0-9_-]{1,120}")) throw new IOException();
            return id;
        } catch (Failure e) { throw e; }
        catch (Exception e) { throw new Failure("Word 联网解析失败，请检查网络后重试。"); }
        finally { if (http != null) http.disconnect(); }
    }

    private static void removeUploadedWord(String key, String id) {
        HttpsURLConnection http = null;
        try {
            http = connect(FILES + "/" + id, key, "DELETE", 3000);
            http.setConnectTimeout(3000);
            http.getResponseCode();
        } catch (IOException ignored) {
            // The one-hour expiration also applies if deletion is interrupted.
        } finally { if (http != null) http.disconnect(); }
    }

    private static HttpsURLConnection connect(String url, String key, String method, int timeout) throws IOException {
        HttpsURLConnection http = (HttpsURLConnection) new URL(url).openConnection();
        http.setConnectTimeout(7000);
        http.setReadTimeout(timeout);
        http.setInstanceFollowRedirects(false);
        http.setRequestMethod(method);
        http.setRequestProperty("Authorization", "Bearer " + key);
        return http;
    }

    private static JSONObject readJson(HttpsURLConnection http) throws Exception {
        try (InputStream in = http.getInputStream(); ByteArrayOutputStream buffer = new ByteArrayOutputStream()) {
            byte[] chunk = new byte[8192];
            for (int count; (count = in.read(chunk)) != -1;) {
                if (buffer.size() + count > 1_000_000) throw new IOException();
                buffer.write(chunk, 0, count);
            }
            return new JSONObject(new String(buffer.toByteArray(), StandardCharsets.UTF_8));
        }
    }

    static int readTimeout(int value) {
        return Math.max(10000, Math.min(90000, value));
    }

    static String jsonContent(String content) {
        String value = content.trim();
        if (value.startsWith("```") && value.endsWith("```") && value.length() >= 6) {
            value = value.substring(3, value.length() - 3).trim();
            if (value.regionMatches(true, 0, "json", 0, 4)) value = value.substring(4).trim();
        }
        return value;
    }

    static JSONObject buildRequestBody(String provider, String system, Object user, int limit) throws org.json.JSONException {
        JSONObject body = new JSONObject().put("model", modelFor(provider))
            .put("response_format", new JSONObject().put("type", "json_object"))
            .put("max_tokens", limit)
            .put("messages", new JSONArray()
                .put(new JSONObject().put("role", "system").put("content", system))
                .put(new JSONObject().put("role", "user").put("content", user)));
        if (PROVIDER_DEEPSEEK.equals(provider)) body.put("thinking", new JSONObject().put("type", "disabled"));
        return body;
    }

    JSONObject complete(String system, Object user, int limit, int timeoutMs) throws Failure {
        // Snapshot the pair together so switching providers never redirects an in-flight key.
        String selected, key;
        synchronized (this) {
            selected = provider();
            key = read();
        }
        return request(selected, key, system, user, limit, timeoutMs);
    }

    private JSONObject request(String provider, String key, String system, Object user, int limit, int timeoutMs) throws Failure {
        HttpsURLConnection http = null;
        try {
            JSONObject request = buildRequestBody(provider, system, user, limit);
            byte[] payload = request.toString().getBytes(StandardCharsets.UTF_8);
            http = connect(endpointFor(provider), key, "POST", readTimeout(timeoutMs));
            http.setRequestProperty("Content-Type", "application/json; charset=utf-8");
            http.setDoOutput(true);
            http.setFixedLengthStreamingMode(payload.length);
            try (OutputStream out = http.getOutputStream()) { out.write(payload); }
            int code = http.getResponseCode();
            if (code != 200) throw new Failure(messageFor(code));
            JSONObject raw = readJson(http);
            String content = raw.getJSONArray("choices").getJSONObject(0).getJSONObject("message").getString("content");
            return new JSONObject(jsonContent(content));
        } catch (Failure e) { throw e; }
        catch (java.net.SocketTimeoutException e) { throw new Failure("联网请求超时。"); }
        catch (IOException e) { throw new Failure("夙烟暂时连不上网络，请检查手机网络后重试。"); }
        catch (Exception e) { throw new Failure("这次联网回复无法读取，请重试。"); }
        finally { if (http != null) http.disconnect(); }
    }

    static String messageFor(int http) {
        switch (http) {
            case 408: case 504: return "联网整理超时";
            case 401: return "API 密钥无效或已撤销。";
            case 402: return "API 账户余额不足。";
            case 403: return "当前 API 密钥没有访问权限。";
            case 429: return "当前请求过多，请稍后重试。";
            default: return "夙烟暂时无法处理这次联网请求。";
        }
    }

    static final class Failure extends Exception {
        Failure(String message) { super(message); }
    }
}

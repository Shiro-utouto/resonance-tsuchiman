package app.kataribe.souba;

import android.content.Context;
import com.google.firebase.FirebaseApp;
import com.google.firebase.messaging.FirebaseMessaging;
import org.json.JSONException;
import org.json.JSONObject;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** 見張り役（Cloudflare）との通信。 */
final class Api {
    interface Done { void got(int status, String body); }
    private static final ExecutorService LINE = Executors.newSingleThreadExecutor();
    private Api() {}

    static HttpURLConnection open(String method, String path) throws IOException { return open(method, path, Key.now()); }
    static HttpURLConnection open(String method, String path, String key) throws IOException {
        HttpURLConnection h = (HttpURLConnection) new URL(BuildConfig.SERVER + path).openConnection();
        h.setRequestMethod(method);
        h.setConnectTimeout(15000);
        h.setReadTimeout(40000);
        h.setInstanceFollowRedirects(false);
        h.setRequestProperty("Authorization", "Bearer " + key);
        return h;
    }

    static void call(String method, String path, String body, Done done) {
        LINE.execute(() -> {
            try {
                Key.ensure();
                String key = Key.now();
                Object[] r = once(method, path, body, key);
                if ((int) r[0] == 401 && Key.lost(key)) { Key.ensure(); r = once(method, path, body, Key.now()); }   // 登録がやり直された
                new JSONObject((String) r[1]);   // JSON でない答えは失敗として扱う
                done.got((int) r[0], (String) r[1]);
            } catch (IOException | JSONException | RuntimeException e) {
                done.got(0, "");
            }
        });
    }

    /** 1回だけ頼む。{答えの番号, 中身} を返す。 */
    static Object[] once(String method, String path, String body, String key) throws IOException {
        HttpURLConnection h = open(method, path, key);
        try {
            if (!method.equals("GET")) {
                h.setDoOutput(true);
                h.setRequestProperty("Content-Type", "application/json");
                try (OutputStream o = h.getOutputStream()) { o.write((body == null ? "" : body).getBytes(StandardCharsets.UTF_8)); }
            }
            int status = h.getResponseCode();
            InputStream in = status >= 400 ? h.getErrorStream() : h.getInputStream();
            return new Object[]{status, in == null ? "" : Names.read(in)};
        } finally { h.disconnect(); }
    }

    static void sendToken(String token) {
        try { call("PUT", "/token", new JSONObject().put("token", token).toString(), (s, b) -> {}); } catch (JSONException e) { /* 起きない */ }
    }

    /** 開くたびに登録し直す。登録が切れていても、アプリを開けば直る。 */
    static void register(Context c) {
        if (FirebaseApp.getApps(c).isEmpty()) return;   // 試し版には Firebase がない
        FirebaseMessaging.getInstance().getToken().addOnSuccessListener(Api::sendToken);
    }
}

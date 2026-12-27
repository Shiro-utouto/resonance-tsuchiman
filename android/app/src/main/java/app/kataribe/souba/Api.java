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

    static HttpURLConnection open(String method, String path) throws IOException {
        HttpURLConnection h = (HttpURLConnection) new URL(BuildConfig.SERVER + path).openConnection();
        h.setRequestMethod(method);
        h.setConnectTimeout(15000);
        h.setReadTimeout(40000);
        h.setInstanceFollowRedirects(false);
        h.setRequestProperty("Authorization", "Bearer " + BuildConfig.KEY);
        return h;
    }

    static void call(String method, String path, String body, Done done) {
        LINE.execute(() -> {
            HttpURLConnection h = null;
            try {
                h = open(method, path);
                if (!method.equals("GET")) {
                    h.setDoOutput(true);
                    h.setRequestProperty("Content-Type", "application/json");
                    try (OutputStream o = h.getOutputStream()) { o.write((body == null ? "" : body).getBytes(StandardCharsets.UTF_8)); }
                }
                int status = h.getResponseCode();
                InputStream in = status >= 400 ? h.getErrorStream() : h.getInputStream();
                String text = in == null ? "" : Names.read(in);
                new JSONObject(text);   // JSON でない答えは失敗として扱う
                done.got(status, text);
            } catch (IOException | JSONException | RuntimeException e) {
                done.got(0, "");
            } finally { if (h != null) h.disconnect(); }
        });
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

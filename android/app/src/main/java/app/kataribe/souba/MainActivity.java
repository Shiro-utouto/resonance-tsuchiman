package app.kataribe.souba;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.NotificationManager;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import org.json.JSONObject;

/** 画面は assets/index.html。ここは、その画面と端末とをつなぐだけ。 */
public class MainActivity extends Activity {
    private WebView web;
    private boolean ready;
    private String tab;
    private MediaPlayer player;

    @SuppressLint("SetJavaScriptEnabled")
    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        web = new WebView(this);
        web.setBackgroundColor(0xFF140E11);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setTextZoom(100);
        web.setWebViewClient(new WebViewClient() {
            // 同梱した画面のほかには移動しない
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return true; }
            @Override public void onPageFinished(WebView v, String url) { ready = true; openTab(); }
        });
        web.addJavascriptInterface(new Bridge(), "Native");
        setContentView(web);
        tab = getIntent().getStringExtra("tab");
        web.loadUrl("file:///android_asset/index.html");
        if (Build.VERSION.SDK_INT >= 33) requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 1);
        Api.register(this);
        Update.changed = () -> js("window.update&&update()");
        Update.look(this, false);
    }

    @Override protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        tab = i.getStringExtra("tab");
        openTab();
    }
    private void openTab() {
        if (ready && tab != null) js("openTab(" + JSONObject.quote(tab.equals("log") ? "log" : "list") + ")");
        if (ready) tab = null;
    }
    @Override protected void onResume() { super.onResume(); web.onResume(); if (ready) js("wake()"); Update.back(this); Update.look(this, false); }
    @Override protected void onPause() { web.onPause(); super.onPause(); }
    @Override protected void onDestroy() {
        Update.changed = null;
        if (player != null) player.release();
        web.destroy();
        web = null;
        super.onDestroy();
    }
    @SuppressWarnings("deprecation")
    @Override public void onBackPressed() {
        web.evaluateJavascript("goBack()", r -> { if (!"true".equals(r)) finish(); });
    }
    private void js(String code) { runOnUiThread(() -> { if (web != null) web.evaluateJavascript(code, null); }); }

    private final class Bridge {
        @JavascriptInterface public String names() { return Names.text(MainActivity.this); }
        @JavascriptInterface public String settings() { return Settings.raw(MainActivity.this); }
        @JavascriptInterface public void saveSettings(String json) { Settings.save(MainActivity.this, json); }
        @JavascriptInterface public boolean notifOn() { return getSystemService(NotificationManager.class).areNotificationsEnabled(); }
        @JavascriptInterface public void call(int id, String method, String path, String body) {
            Api.call(method, path, body, (status, text) -> js("NativeCb(" + id + "," + status + "," + JSONObject.quote(text) + ")"));
        }
        @JavascriptInterface public void play(String name) {
            int raw = name.equals("bell") ? R.raw.bell : name.equals("box") ? R.raw.box : name.equals("glass") ? R.raw.glass : 0;
            runOnUiThread(() -> {
                if (player != null) { player.release(); player = null; }
                if (raw == 0) return;
                player = MediaPlayer.create(MainActivity.this, raw, new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION).build(), 0);
                if (player != null) player.start();
            });
        }
        @JavascriptInterface public String update() { return Update.json(MainActivity.this); }
        @JavascriptInterface public void look() { Update.look(MainActivity.this, true); }
        @JavascriptInterface public void install() { runOnUiThread(() -> Update.install(MainActivity.this)); }
        @JavascriptInterface public void openNotif() {
            startActivity(new Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, getPackageName()));
        }
        @JavascriptInterface public void openApp() {
            startActivity(new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName())));
        }
    }
}

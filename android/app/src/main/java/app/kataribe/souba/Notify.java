package app.kataribe.souba;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.BitmapShader;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Shader;
import android.media.AudioAttributes;
import android.net.Uri;
import java.io.IOException;
import java.io.InputStream;
import java.text.NumberFormat;
import java.util.Locale;
import java.util.Map;

/** 届いた知らせを通知として出す。商品、駅、値段を先に書き、語り手のひとことは最後に添える。 */
final class Notify {
    private static final String[] SOUNDS = {"bell", "box", "glass", "none"};
    private static final String[] LABELS = {"朽ちた鐘", "壊れかけのオルゴール", "ひび割れた硝子", "音なし"};
    private static final String[] TALES = {
        "こうして値札は、約束の数を指しました。", "鐘が鳴り、物語はここで動きます。", "さあ、この頁はあなたの番です。",
        "霧が晴れると、待ちわびた数がありました。", "欠けた月だけが、その数を先に見ていました。"};
    private Notify() {}

    static Uri sound(Context c, String name) { return Uri.parse("android.resource://" + c.getPackageName() + "/raw/" + name); }

    // Android 8 からは音と振動が通知の種類ごとに決まるので、組み合わせの数だけ用意する
    static void channels(Context c) {
        NotificationManager m = c.getSystemService(NotificationManager.class);
        AudioAttributes a = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build();
        for (int k = 0; k < SOUNDS.length; k++) for (int v = 0; v < 2; v++) {
            NotificationChannel ch = new NotificationChannel(SOUNDS[k] + v, LABELS[k] + (v == 1 ? "＋振動" : ""), NotificationManager.IMPORTANCE_HIGH);
            ch.setSound(SOUNDS[k].equals("none") ? null : sound(c, SOUNDS[k]), SOUNDS[k].equals("none") ? null : a);
            ch.enableVibration(v == 1);
            if (v == 1) ch.setVibrationPattern(new long[]{0, 90, 60, 160});
            m.createNotificationChannel(ch);
        }
        NotificationChannel q = new NotificationChannel("quiet", "静かな時間", NotificationManager.IMPORTANCE_LOW);
        q.setSound(null, null);
        q.enableVibration(false);
        m.createNotificationChannel(q);
    }

    static void show(Context c, Map<String, String> d) {
        String kind = String.valueOf(d.get("kind")), title, text;
        boolean hit = kind.equals("hit"), test = kind.equals("test");
        if (hit || test && d.get("i") != null) {   // 試しの通知も、画面の見本と同じ形にする。本物と取り違えないよう、頭に印をつける
            boolean pct = "pct".equals(d.get("u"));   // パーセントで決めた目標は、パーセントを先に書く
            title = (test ? "【試し】" : "") + Names.item(c, d.get("i")) + "が " + (pct ? num(d.get("q")) + "%" : num(d.get("v")));
            text = Names.station(c, d.get("s")) + "で" + ("buy".equals(d.get("sd")) ? "買う" : "売る") + "値段" + (pct ? " " + num(d.get("v")) : "") + "／目標 " + num(d.get("t")) + (pct ? "%" : "") + " " + ("ge".equals(d.get("op")) ? "以上" : "以下") + "に到達" + more(c, d.get("more"));
        } else if (kind.equals("trouble")) {
            title = "相場を読めていない";
            text = "refused".equals(d.get("why")) ? "相場チェッカーに断られたので、見張りを止めた。アプリを開いて確かめてほしい。" : "1時間続けて値段を読めていない。自動でまた試す。";
        } else if (test) {
            title = "試しの通知";
            text = "見張り役からこの端末まで届いた。";
        } else if (kind.equals("update")) {
            int code;
            try { code = Integer.parseInt(String.valueOf(d.get("code"))); } catch (NumberFormatException e) { return; }
            if (code <= Update.installed(c)) return;
            title = "新しい版 0." + code + " がある";
            text = "開くと落ちてきて、入れ替えられる。見張りはそのまま残る。";
        } else if (kind.equals("updated")) {
            title = "新しい版 " + BuildConfig.VERSION_NAME + " に入れ替わった";
            text = "見張りはそのまま続いている。";
        } else return;

        var s = Settings.read(c);
        boolean app = kind.startsWith("update"), quiet = app || Settings.quietNow(c) && !test;   // 版の知らせは鳴らさない
        String snd = s.optString("snd", "bell"), channel = "none0";
        for (String x : SOUNDS) if (x.equals(snd)) channel = snd + (s.optBoolean("vib", true) ? 1 : 0);
        String tale = s.optBoolean("tale", true) && !kind.equals("trouble") ? "\n" + (app ? "語り手が、古い頁を綴じ直しました。" : TALES[test ? 0 : (int) (System.currentTimeMillis() / 60000 % TALES.length)]) : "";
        int id = hit ? ("w" + d.get("id")).hashCode() : app ? "update".hashCode() : kind.hashCode();
        PendingIntent open = PendingIntent.getActivity(c, id, new Intent(c, MainActivity.class).putExtra("tab", hit ? "log" : "list").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification n = new Notification.Builder(c, quiet ? "quiet" : channel)
            .setSmallIcon(R.drawable.ic_hat).setLargeIcon(face(c)).setColor(0xFF8A1C26)
            .setContentTitle(title).setContentText(text).setStyle(new Notification.BigTextStyle().bigText(text + tale))
            .setCategory(Notification.CATEGORY_EVENT).setShowWhen(true).setAutoCancel(true).setContentIntent(open).build();
        c.getSystemService(NotificationManager.class).notify(id, n);
    }

    /** 「どこかの駅」の見張りで、同時に届いたほかの駅。「駅:値段」か「駅:値段:パーセント」を、「,」でつないで届く。 */
    private static String more(Context c, String list) {
        if (list == null || list.isEmpty()) return "";
        StringBuilder o = new StringBuilder("\nほか ");
        for (String x : list.split(",")) {
            String[] p = x.split(":");
            if (p.length < 2) continue;
            if (o.length() > 4) o.append("、");
            o.append(Names.station(c, p[0])).append(' ').append(num(p[1]));
        }
        return o.length() > 4 ? o.toString() : "";
    }

    private static String num(String v) {
        try { return NumberFormat.getNumberInstance(Locale.JAPAN).format(Double.parseDouble(v)); } catch (RuntimeException e) { return String.valueOf(v); }
    }

    /** 語り手の顔。画面と同じ絵を丸く抜く。 */
    private static Bitmap face(Context c) {
        try (InputStream in = c.getAssets().open("art/face.webp")) {
            Bitmap a = BitmapFactory.decodeStream(in);
            if (a == null) return null;
            Bitmap b = Bitmap.createBitmap(a.getWidth(), a.getHeight(), Bitmap.Config.ARGB_8888);
            Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
            p.setShader(new BitmapShader(a, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP));
            float r = a.getWidth() / 2f;
            new Canvas(b).drawCircle(r, r, r, p);
            return b;
        } catch (IOException e) { return null; }
    }
}

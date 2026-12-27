package app.kataribe.souba;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.net.Uri;
import android.os.Build;
import android.os.SystemClock;
import org.json.JSONException;
import org.json.JSONObject;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.HashSet;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * アプリの新しい版を見張り役から落とし、確かめて、入れ替えを頼む。
 * 最後に決めるのは、端末が出す確認画面。ここから勝手に入れ替わることはない。
 */
final class Update {
    private static final ExecutorService LINE = Executors.newSingleThreadExecutor();
    private static final long GAP = 30 * 60 * 1000, MAX = 60_000_000;
    // idle / checking / latest / loading / ready / asking / error
    private static volatile String state = "idle", why = "", name = "", sha = "";
    private static volatile int code, pct;
    private static volatile long last = -GAP;
    private static volatile boolean wanted;
    static volatile Runnable changed;
    private Update() {}

    static int installed(Context c) {
        try { return c.getPackageManager().getPackageInfo(c.getPackageName(), 0).versionCode; } catch (PackageManager.NameNotFoundException e) { return 0; }
    }
    static String json(Context c) {
        try {
            return new JSONObject().put("now", BuildConfig.VERSION_NAME).put("state", state).put("why", why).put("name", name).put("pct", pct)
                .put("may", c.getPackageManager().canRequestPackageInstalls()).toString();
        } catch (JSONException e) { return "{}"; }
    }
    private static void to(String s, String w) {
        state = s; why = w;
        Runnable r = changed;
        if (r != null) r.run();
    }
    private static File dir(Context c) { return new File(c.getCacheDir(), "update"); }
    static void clean(Context c) {
        File[] all = dir(c).listFiles();
        if (all != null) for (File f : all) f.delete();
    }

    /** 開いたときは30分に1回まで。手で押したときは、いつでも探す。 */
    static void look(Context context, boolean byHand) {
        Context c = context.getApplicationContext();
        long now = SystemClock.elapsedRealtime();
        if (state.equals("checking") || state.equals("loading") || (!byHand && (now - last < GAP || state.equals("ready") || state.equals("asking")))) return;
        last = now;
        to("checking", "");
        LINE.execute(() -> {
            try { find(c); }
            catch (Bad e) { clean(c); to("error", e.getMessage()); }
            catch (IOException | JSONException | RuntimeException e) { to("error", "net"); }
        });
    }

    private static final class Bad extends Exception { Bad(String why) { super(why); } }

    private static void find(Context c) throws IOException, JSONException, Bad {
        HttpURLConnection h = Api.open("GET", "/update");
        JSONObject v;
        try {
            if (h.getResponseCode() != 200) throw new IOException();
            v = new JSONObject(Names.read(h.getInputStream()));
        } finally { h.disconnect(); }
        int n = v.optInt("code");
        if (n <= installed(c)) { clean(c); to("latest", ""); return; }
        long size = v.getLong("size");
        if (size <= 0 || size > MAX) throw new Bad("broken");
        code = n; name = v.getString("name"); sha = v.getString("sha256"); pct = 0;
        File done = new File(dir(c), "app-" + n + ".apk");
        if (!done.isFile() || !sha.equals(hash(done))) {
            to("loading", "");
            clean(c);
            dir(c).mkdirs();
            File part = new File(dir(c), "part");
            load(part, size);
            if (part.length() != size || !sha.equals(hash(part))) throw new Bad("broken");
            if (!part.renameTo(done)) throw new IOException();
        }
        verify(c, done);
        to("ready", "");
    }

    private static void load(File to, long size) throws IOException {
        HttpURLConnection h = Api.open("GET", "/update/apk");
        try (OutputStream out = new FileOutputStream(to)) {
            if (h.getResponseCode() != 200) throw new IOException();
            InputStream in = h.getInputStream();
            byte[] b = new byte[65536];
            long sum = 0;
            for (int n; (n = in.read(b)) > 0; ) {
                sum += n;
                if (sum > size) throw new IOException();
                out.write(b, 0, n);
                int p = (int) (sum * 100 / size);
                if (p >= pct + 5) { pct = p; to("loading", ""); }
            }
        } finally { h.disconnect(); }
    }

    private static String hash(File f) throws IOException {
        try (InputStream in = new FileInputStream(f)) {
            MessageDigest d = MessageDigest.getInstance("SHA-256");
            byte[] b = new byte[65536];
            for (int n; (n = in.read(b)) > 0; ) d.update(b, 0, n);
            StringBuilder s = new StringBuilder();
            for (byte x : d.digest()) s.append(String.format("%02x", x));
            return s.toString();
        } catch (GeneralSecurityException e) { throw new IOException(e); }
    }

    /** 同じアプリで、いまより新しく、同じ署名のものだけを通す。 */
    @SuppressWarnings("deprecation")
    private static void verify(Context c, File f) throws Bad {
        PackageManager m = c.getPackageManager();
        try {
            PackageInfo a = m.getPackageArchiveInfo(f.getPath(), PackageManager.GET_SIGNATURES), b = m.getPackageInfo(c.getPackageName(), PackageManager.GET_SIGNATURES);
            if (a == null) throw new Bad("broken");
            if (!c.getPackageName().equals(a.packageName) || a.versionCode != code || a.versionCode <= b.versionCode || !same(a.signatures, b.signatures)) throw new Bad("wrong");
        } catch (PackageManager.NameNotFoundException e) { throw new Bad("wrong"); }
    }
    private static boolean same(Signature[] a, Signature[] b) {
        return a != null && b != null && a.length > 0 && new HashSet<>(Arrays.asList(a)).equals(new HashSet<>(Arrays.asList(b)));
    }

    /** 「入れ替える」を押したとき。初めてなら、先に端末の許可の画面を開く。 */
    static void install(Activity a) {
        if (!state.equals("ready")) return;
        if (!a.getPackageManager().canRequestPackageInstalls()) {
            wanted = true;
            a.startActivity(new Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + a.getPackageName())));
            return;
        }
        wanted = false;
        Context c = a.getApplicationContext();
        to("asking", "");
        LINE.execute(() -> {
            File f = new File(dir(c), "app-" + code + ".apk");
            try {
                if (!f.isFile() || !sha.equals(hash(f))) throw new Bad("broken");   // 落としてから変わっていないか、直前にもう一度
                verify(c, f);
                hand(c, f);
            } catch (Bad e) { clean(c); to("error", e.getMessage()); }
            catch (IOException | RuntimeException e) { to("ready", "install"); }
        });
    }
    /** 許可の画面から戻ってきたら、続きをする。 */
    static void back(Activity a) {
        if (wanted && a.getPackageManager().canRequestPackageInstalls()) install(a);
        wanted = false;
    }

    private static void hand(Context c, File f) throws IOException {
        PackageInstaller p = c.getPackageManager().getPackageInstaller();
        for (PackageInstaller.SessionInfo old : p.getMySessions()) p.abandonSession(old.getSessionId());
        PackageInstaller.SessionParams o = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        o.setAppPackageName(c.getPackageName());
        o.setSize(f.length());
        int id = p.createSession(o);
        try (PackageInstaller.Session s = p.openSession(id)) {
            try (InputStream in = new FileInputStream(f); OutputStream out = s.openWrite("app", 0, f.length())) {
                byte[] b = new byte[65536];
                for (int n; (n = in.read(b)) > 0; ) out.write(b, 0, n);
                s.fsync(out);
            }
            Intent i = new Intent(c, UpdateReceiver.class).setAction(UpdateReceiver.STEP);
            s.commit(PendingIntent.getBroadcast(c, id, i, PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0)).getIntentSender());
        }
    }
    static void ended(boolean byKen) { to("ready", byKen ? "cancel" : "install"); }
}

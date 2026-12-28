package app.kataribe.souba;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.SystemClock;
import java.io.IOException;
import java.security.SecureRandom;

/**
 * 見張り役と話すための鍵。最初につながったときに、この端末だけの鍵を作って登録する。
 * 登録が済むまでは、配布時に入っている鍵を使う。
 */
final class Key {
    private static final long GAP = 60_000;
    private static SharedPreferences box;
    private static volatile String own;
    private static long tried = -GAP;
    private Key() {}

    static void start(Context c) {
        box = c.getSharedPreferences("key", Context.MODE_PRIVATE);
        own = box.getString("own", null);
    }
    static String now() { String k = own; return k != null ? k : BuildConfig.KEY; }

    /** まだなら登録する。つながらなければ、次に話すときにまた試す（1分に1回まで）。 */
    static synchronized void ensure() {
        long t = SystemClock.elapsedRealtime();
        if (own != null || BuildConfig.KEY.length() != 64 || t - tried < GAP) return;   // 試し版には本物の鍵がない
        tried = t;
        String next = box.getString("next", null);
        if (next == null) {
            byte[] b = new byte[32];
            new SecureRandom().nextBytes(b);
            StringBuilder s = new StringBuilder();
            for (byte x : b) s.append(String.format("%02x", x));
            next = s.toString();
            if (!box.edit().putString("next", next).commit()) return;   // 残せないうちに登録すると、なくしてしまう
        }
        try {
            // 2つめは、前に登録できていたのに答えだけ届かなかったとき
            if (put(BuildConfig.KEY, next) != 200 && put(next, next) != 200) return;
            if (box.edit().putString("own", next).remove("next").commit()) own = next;
        } catch (IOException | RuntimeException e) { /* 次に話すときにまた試す */ }
    }
    private static int put(String as, String key) throws IOException {
        return (int) Api.once("PUT", "/key", "{\"key\":\"" + key + "\"}", as)[0];
    }

    /** 自分の鍵が通らなくなった（登録がやり直された）。同じ鍵で登録し直せるようにする。 */
    static synchronized boolean lost(String used) {
        if (own == null || !own.equals(used)) return false;
        box.edit().putString("next", own).remove("own").commit();
        own = null;
        tried = -GAP;
        return true;
    }
}

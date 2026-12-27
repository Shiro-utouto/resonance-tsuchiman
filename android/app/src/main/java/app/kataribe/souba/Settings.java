package app.kataribe.souba;

import android.content.Context;
import org.json.JSONException;
import org.json.JSONObject;
import java.util.Calendar;

/** 通知の設定。端末の中だけに置く。 */
final class Settings {
    static final String FIRST = "{\"quiet\":true,\"a\":\"00:00\",\"b\":\"07:00\",\"snd\":\"bell\",\"vib\":true,\"tale\":true}";
    private Settings() {}

    static String raw(Context c) {
        return c.getSharedPreferences("set", Context.MODE_PRIVATE).getString("json", FIRST);
    }
    static JSONObject read(Context c) {
        try { return new JSONObject(raw(c)); } catch (JSONException e) { return new JSONObject(); }
    }
    static void save(Context c, String json) {
        try {
            new JSONObject(json);
            c.getSharedPreferences("set", Context.MODE_PRIVATE).edit().putString("json", json).apply();
        } catch (JSONException e) { /* 壊れた設定は保存しない */ }
    }
    static boolean quietNow(Context c) {
        JSONObject s = read(c);
        Calendar t = Calendar.getInstance();
        return Quiet.now(s.optBoolean("quiet", true), Quiet.minutes(s.optString("a"), 0), Quiet.minutes(s.optString("b"), 420),
                t.get(Calendar.HOUR_OF_DAY) * 60 + t.get(Calendar.MINUTE));
    }
}

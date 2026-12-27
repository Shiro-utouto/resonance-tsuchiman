package app.kataribe.souba;

import android.content.Context;
import org.json.JSONException;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

final class Names {
    private static String text;
    private static JSONObject table;
    private Names() {}

    static synchronized String text(Context c) {
        if (text == null) {
            try (InputStream in = c.getAssets().open("names.json")) { text = read(in); }
            catch (IOException e) { return "{\"stations\":{},\"items\":{}}"; }
        }
        return text;
    }
    private static synchronized String of(Context c, String kind, String id, String word) {
        try {
            if (table == null) table = new JSONObject(text(c));
            return table.getJSONObject(kind).optString(id, word + " " + id);
        } catch (JSONException e) { return word + " " + id; }
    }
    static String item(Context c, String id) { return of(c, "items", id, "商品"); }
    static String station(Context c, String id) { return of(c, "stations", id, "駅"); }

    static String read(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] b = new byte[8192];
        for (int n; (n = in.read(b)) > 0; ) out.write(b, 0, n);
        return new String(out.toByteArray(), StandardCharsets.UTF_8);
    }
}

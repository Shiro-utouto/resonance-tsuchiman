package app.kataribe.souba;

/** 静かな時間の判定。時刻は「時*60+分」。終わりの時刻ちょうどからは鳴らす。 */
final class Quiet {
    private Quiet() {}

    static int minutes(String hhmm, int fallback) {
        try {
            String[] p = hhmm.split(":");
            int h = Integer.parseInt(p[0]), m = Integer.parseInt(p[1]);
            return h < 0 || h > 23 || m < 0 || m > 59 ? fallback : h * 60 + m;
        } catch (RuntimeException e) { return fallback; }
    }

    static boolean now(boolean on, int from, int to, int now) {
        if (!on || from == to) return false;
        return from < to ? now >= from && now < to : now >= from || now < to;
    }
}

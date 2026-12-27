package app.kataribe.souba;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import java.util.Map;

/** 入れ替えの途中経過と、入れ替わったあとの知らせを受け取る。 */
public class UpdateReceiver extends BroadcastReceiver {
    static final String STEP = "app.kataribe.souba.STEP";

    @SuppressWarnings("deprecation")
    @Override public void onReceive(Context c, Intent i) {
        if (Intent.ACTION_MY_PACKAGE_REPLACED.equals(i.getAction())) {
            Update.clean(c);
            Notify.show(c, Map.of("kind", "updated"));
            return;
        }
        if (!STEP.equals(i.getAction())) return;
        int s = i.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        if (s == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            Intent ask = i.getParcelableExtra(Intent.EXTRA_INTENT);
            if (ask != null) c.startActivity(ask.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            else Update.ended(false);
        } else if (s != PackageInstaller.STATUS_SUCCESS) Update.ended(s == PackageInstaller.STATUS_FAILURE_ABORTED);
    }
}

package app.kataribe.souba;

import android.app.Application;

public class App extends Application {
    @Override public void onCreate() {
        super.onCreate();
        Key.start(this);
        Notify.channels(this);
    }
}

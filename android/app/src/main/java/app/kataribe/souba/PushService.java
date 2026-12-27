package app.kataribe.souba;

import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

public class PushService extends FirebaseMessagingService {
    @Override public void onMessageReceived(RemoteMessage m) { Notify.show(this, m.getData()); }
    @Override public void onNewToken(String token) { Api.sendToken(token); }
}

package asia.burmanext.meb.admin;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;

import androidx.annotation.NonNull;

import com.google.androidbrowserhelper.trusted.DelegationService;

/** Shows the site's notifications for Chrome, new orders on the loud channel. */
public class OrderService extends DelegationService {
    @Override
    public boolean onNotifyNotificationWithChannel(@NonNull String tag, int id, @NonNull Notification n, @NonNull String channel) {
        if (!tag.contains(Orders.TAG)) return super.onNotifyNotificationWithChannel(tag, id, n, channel);
        if (Orders.justRang(tag.substring(tag.indexOf(Orders.TAG) + Orders.TAG.length()))) return true;
        Orders.channel(this);
        NotificationManager m = getSystemService(NotificationManager.class);
        NotificationChannel ch = m.getNotificationChannel(Orders.ID);
        if (!m.areNotificationsEnabled() || ch.getImportance() == NotificationManager.IMPORTANCE_NONE) return false;
        Notification loud = Notification.Builder.recoverBuilder(this, n)
                .setChannelId(Orders.ID)
                .setCategory(Notification.CATEGORY_ALARM)
                .setVisibility(Notification.VISIBILITY_PRIVATE)
                .setOnlyAlertOnce(false)
                // Chrome groups them, and a group can keep its members silent
                .setGroup(null)
                .setGroupAlertBehavior(Notification.GROUP_ALERT_ALL)
                .build();
        m.notify(tag, id, loud);
        return true;
    }
}

package asia.burmanext.meb.admin;

import static org.junit.Assert.*;

import android.app.*;
import android.content.Context;
import android.media.AudioAttributes;

import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.*;
import org.robolectric.annotation.Config;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = {28, 34})
public class OrderServiceTest {
    private final OrderService s = Robolectric.setupService(OrderService.class);
    private final NotificationManager m = (NotificationManager) s.getSystemService(Context.NOTIFICATION_SERVICE);

    private Notification fromChrome() {
        return new Notification.Builder(s, "sites").setSmallIcon(android.R.drawable.ic_dialog_info).setContentTitle("Order အသစ်")
                .setContentText("TM-AAAABBBB").setGroup("site").setGroupAlertBehavior(Notification.GROUP_ALERT_SUMMARY).build();
    }

    @Test public void newOrderIsLoud() {
        assertTrue(s.onNotifyNotificationWithChannel("p#https://meb.burmanext.asia#1order:abc", -1, fromChrome(), "Notifications"));
        Notification n = m.getActiveNotifications()[0].getNotification();
        assertEquals(Orders.ID, n.getChannelId());
        assertEquals("TM-AAAABBBB", n.extras.getCharSequence(Notification.EXTRA_TEXT).toString());
        assertEquals(Notification.GROUP_ALERT_ALL, n.getGroupAlertBehavior());
        NotificationChannel ch = m.getNotificationChannel(Orders.ID);
        assertEquals(NotificationManager.IMPORTANCE_HIGH, ch.getImportance());
        assertEquals(AudioAttributes.USAGE_ALARM, ch.getAudioAttributes().getUsage());
        assertTrue(ch.getSound().toString().endsWith("/" + R.raw.order));
    }

    @Test public void otherNotesStayNormal() {
        assertTrue(s.onNotifyNotificationWithChannel("p#https://meb.burmanext.asia#1rate", -1, fromChrome(), "Notifications"));
        assertNotEquals(Orders.ID, m.getActiveNotifications()[0].getNotification().getChannelId());
    }

    /** androidbrowserhelper 2.8.0 crashes at every start when the app does not declare this one. */
    @Test public void declaresWhatTheLibraryNeeds() throws Exception {
        s.getPackageManager().getActivityInfo(new android.content.ComponentName(s, com.google.androidbrowserhelper.trusted.ManageDataLauncherActivity.class), 0);
    }
}

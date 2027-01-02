package asia.burmanext.meb.admin;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.SystemClock;

/** The loud channel for new orders. A channel's sound is fixed once made: a new sound needs a new ID. */
final class Orders {
    static final String ID = "orders_2";
    /** public/sw.js and admin.html give every new-order notification a tag that starts so. */
    static final String TAG = "order:";

    static void channel(Context c) {
        NotificationChannel ch = new NotificationChannel(ID, c.getString(R.string.channel), NotificationManager.IMPORTANCE_HIGH);
        // As an alarm: it follows the alarm volume and is heard when the phone is on silent
        ch.setSound(Uri.parse("android.resource://" + c.getPackageName() + "/" + R.raw.order),
                new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
        ch.enableVibration(true);
        ch.setVibrationPattern(new long[]{0, 700, 250, 700, 250, 700, 250, 700, 250, 700});
        ch.enableLights(true);
        NotificationManager m = c.getSystemService(NotificationManager.class);
        m.deleteNotificationChannel("orders_1");
        m.createNotificationChannel(ch);
    }

    private static String last = "";
    private static long at;

    /** True when this order has just sounded: Chrome's notification and our own line can both bring it. */
    static synchronized boolean justRang(String order) {
        long now = SystemClock.elapsedRealtime();
        if (order.equals(last) && now - at < 15_000) return true;
        last = order;
        at = now;
        return false;
    }

    private Orders() {}
}

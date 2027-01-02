package asia.burmanext.meb.admin;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.media.AudioAttributes;
import android.net.Uri;

/** The loud channel for new orders. A channel's sound is fixed once made: a new sound needs a new ID. */
final class Orders {
    static final String ID = "orders_1";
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
        c.getSystemService(NotificationManager.class).createNotificationChannel(ch);
    }

    private Orders() {}
}

package asia.burmanext.meb.admin;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Starts the line again after a restart of the phone, an update, or when the phone stopped it. */
public class Wake extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent i) { LineService.start(c); }
}

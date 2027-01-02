package asia.burmanext.meb.admin;

import android.annotation.SuppressLint;
import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.ConnectivityManager;
import android.net.Network;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.util.Base64;
import android.util.Log;

import androidx.annotation.NonNull;

import java.security.SecureRandom;
import java.util.concurrent.TimeUnit;

import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.WebSocket;
import okhttp3.WebSocketListener;

/** Stays connected to the site, so that a new order sounds without Chrome. */
public class LineService extends Service {
    private static final String TAG = "MebLine", CHANNEL = "line";
    private static final int NOTE = 1, ORDER = 2;
    private static final long CHECK = 10 * 60_000;

    private final Handler main = new Handler(Looper.getMainLooper());
    // The ping finds a dead connection, and keeps the networks between from closing a quiet one
    private final OkHttpClient http = new OkHttpClient.Builder().pingInterval(50, TimeUnit.SECONDS).build();
    private final Runnable open = this::open;
    /** When the owner last opened the app */
    static long opened = -CHECK;
    private WebSocket line;
    private boolean up;
    private long wait = 2000;
    private PowerManager.WakeLock awake;
    private ConnectivityManager.NetworkCallback net;

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences("app", MODE_PRIVATE); }

    /** This phone's own key. The signed-in owner registers it on the Admin page, until then the site refuses it. */
    static synchronized String key(Context c) {
        String k = prefs(c).getString("key", null);
        if (k == null) {
            byte[] b = new byte[32];
            new SecureRandom().nextBytes(b);
            k = Base64.encodeToString(b, Base64.URL_SAFE | Base64.NO_PADDING | Base64.NO_WRAP);
            prefs(c).edit().putString("key", k).apply();
        }
        return k;
    }

    static boolean linked(Context c) { return prefs(c).getBoolean("linked", false); }

    static void start(Context c) {
        try {
            c.startForegroundService(new Intent(c, LineService.class));
        } catch (IllegalStateException e) { // Android does not allow it just now, the next check tries again
            Log.w(TAG, "start", e);
            check(c);
        }
    }

    private static void check(Context c) { check(c, CHECK); }

    private static void check(Context c, long ms) {
        PendingIntent p = PendingIntent.getBroadcast(c, 0, new Intent(c, Wake.class), PendingIntent.FLAG_IMMUTABLE);
        c.getSystemService(AlarmManager.class).setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, SystemClock.elapsedRealtime() + ms, p);
    }

    @SuppressLint("WakelockTimeout")
    @Override
    public void onCreate() {
        super.onCreate();
        Orders.channel(this);
        getSystemService(NotificationManager.class).createNotificationChannel(new NotificationChannel(CHANNEL, getString(R.string.line), NotificationManager.IMPORTANCE_LOW));
        startForeground(NOTE, note());
        awake = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "meb:line");
        awake.acquire();
        net = new ConnectivityManager.NetworkCallback() {
            @Override public void onAvailable(@NonNull Network n) { main.post(() -> { wait = 2000; drop(); later(0); }); }
        };
        getSystemService(ConnectivityManager.class).registerDefaultNetworkCallback(net);
    }

    @Override
    public int onStartCommand(Intent i, int flags, int id) {
        startForeground(NOTE, note());
        check(this);
        if (line == null) later(0);
        return START_STICKY;
    }

    private PendingIntent page() {
        return PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE);
    }

    private Notification note() {
        return new Notification.Builder(this, CHANNEL).setSmallIcon(R.drawable.ic_note).setOngoing(true).setContentIntent(page())
                .setContentTitle(getString(up ? R.string.line_up : linked(this) ? R.string.line_down : R.string.line_new)).build();
    }

    private void show(boolean now) {
        up = now;
        getSystemService(NotificationManager.class).notify(NOTE, note());
    }

    private void later(long ms) { main.removeCallbacks(open); main.postDelayed(open, ms); }

    private void drop() {
        WebSocket was = line;
        line = null;
        if (was != null) was.cancel();
    }

    private void open() {
        if (line != null) return;
        Request r = new Request.Builder().url(BuildConfig.SITE + "/api/app").header("Authorization", "Bearer " + key(this)).build();
        line = http.newWebSocket(r, new WebSocketListener() {
            @Override public void onOpen(@NonNull WebSocket w, @NonNull Response a) {
                main.post(() -> { if (w != line) return; wait = 2000; prefs(LineService.this).edit().putBoolean("linked", true).apply(); show(true); });
            }
            @Override public void onMessage(@NonNull WebSocket w, @NonNull String m) { if (m.startsWith("order ")) main.post(() -> ring(m.substring(6))); }
            @Override public void onClosing(@NonNull WebSocket w, int code, @NonNull String why) { w.close(1000, null); lost(w, null); }
            @Override public void onFailure(@NonNull WebSocket w, @NonNull Throwable e, Response a) { Log.w(TAG, "line " + e); lost(w, a); }
        });
    }

    private void lost(WebSocket w, Response a) {
        boolean refused = a != null && a.code() == 401;
        main.post(() -> {
            if (w != line) return;
            line = null;
            if (refused) prefs(this).edit().putBoolean("linked", false).apply();
            show(false);
            // Not registered yet: the owner may be doing it right now, later on there is no hurry
            later(!refused ? wait : SystemClock.elapsedRealtime() - opened < 5 * 60_000 ? 5000 : CHECK);
            if (!refused) wait = Math.min(wait * 2, 60_000);
        });
    }

    private void ring(String order) {
        if (Orders.justRang(order)) return;
        getSystemService(NotificationManager.class).notify(Orders.TAG, ORDER, new Notification.Builder(this, Orders.ID).setSmallIcon(R.drawable.ic_note)
                .setContentTitle(getString(R.string.order)).setContentText(getString(R.string.order_open)).setCategory(Notification.CATEGORY_ALARM)
                .setContentIntent(page()).setAutoCancel(true).build());
    }

    @Override public IBinder onBind(Intent i) { return null; }

    /** Swiped away: some phones stop the service with it, so it is started again at once. */
    @Override
    public void onTaskRemoved(Intent i) { check(this, 2000); }

    @Override
    public void onDestroy() {
        main.removeCallbacksAndMessages(null);
        drop();
        getSystemService(ConnectivityManager.class).unregisterNetworkCallback(net);
        awake.release();
        super.onDestroy();
    }
}

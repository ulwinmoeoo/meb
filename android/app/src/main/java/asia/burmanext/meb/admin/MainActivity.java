package asia.burmanext.meb.admin;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.AlertDialog;
import android.app.NotificationManager;
import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.os.SystemClock;
import android.provider.Settings;

import com.google.androidbrowserhelper.trusted.LauncherActivity;

/** Opens the Admin page full screen. The first time it asks for notifications and to run without battery limits. */
public class MainActivity extends LauncherActivity {
    private static final int NOTE = 1, BATTERY = 2, LAUNCH = 3;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        if (isFinishing()) return;
        Orders.channel(this);
        getSystemService(NotificationManager.class).cancel(Orders.TAG, 2);
        LineService.opened = SystemClock.elapsedRealtime();
        LineService.start(this);
        if (state != null) return;
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, NOTE);
        else battery();
    }

    @Override
    protected boolean shouldLaunchImmediately() { return false; }

    @Override
    public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(code, permissions, results);
        battery();
    }

    @SuppressLint("BatteryLife")
    private void battery() {
        SharedPreferences p = getSharedPreferences("app", MODE_PRIVATE);
        if (!p.getBoolean("battery", false) && !getSystemService(PowerManager.class).isIgnoringBatteryOptimizations(getPackageName())) {
            p.edit().putBoolean("battery", true).apply();
            try {
                startActivityForResult(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getPackageName())), BATTERY);
                return;
            } catch (ActivityNotFoundException e) { /* this phone has no such screen */ }
        }
        launchLimits();
    }

    /** Honor and Huawei stop apps in the background unless the owner allows it on a screen of their own. */
    private void launchLimits() {
        SharedPreferences p = getSharedPreferences("app", MODE_PRIVATE);
        if (!p.getBoolean("launch", false)) {
            for (String maker : new String[]{"com.hihonor.systemmanager", "com.huawei.systemmanager"}) {
                Intent i = new Intent().setComponent(new ComponentName(maker, maker + ".startupmgr.ui.StartupNormalAppListActivity"));
                if (getPackageManager().resolveActivity(i, 0) == null) continue;
                new AlertDialog.Builder(this, android.R.style.Theme_DeviceDefault_Dialog_Alert).setTitle(R.string.launch_title).setMessage(R.string.launch_text).setCancelable(false)
                        .setPositiveButton(R.string.launch_open, (d, w) -> {
                            p.edit().putBoolean("launch", true).apply();
                            try { startActivityForResult(i, LAUNCH); } catch (ActivityNotFoundException | SecurityException e) { launchTwa(); }
                        }).show();
                return;
            }
        }
        launchTwa();
    }

    /** The first time, the page gets this phone's key and asks the owner to register it. */
    @Override
    protected Uri getLaunchingUrl() {
        Uri u = super.getLaunchingUrl();
        return LineService.linked(this) ? u : u.buildUpon().encodedFragment("app=" + LineService.key(this)).build();
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (code == BATTERY) launchLimits();
        if (code == LAUNCH) launchTwa();
    }
}

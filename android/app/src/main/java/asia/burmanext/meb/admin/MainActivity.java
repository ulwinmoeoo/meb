package asia.burmanext.meb.admin;

import android.Manifest;
import android.annotation.SuppressLint;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.provider.Settings;

import com.google.androidbrowserhelper.trusted.LauncherActivity;

/** Opens the Admin page full screen. The first time it asks for notifications and to run without battery limits. */
public class MainActivity extends LauncherActivity {
    private static final int NOTE = 1, BATTERY = 2;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        if (isFinishing()) return;
        Orders.channel(this);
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
        launchTwa();
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (code == BATTERY) launchTwa();
    }
}

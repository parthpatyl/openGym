package ch.duartesantos.opengym;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import androidx.core.app.ActivityCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(RestTimerPlugin.class);
        registerPlugin(WorkoutWidgetPlugin.class);
        registerPlugin(NativeStoragePlugin.class);
        super.onCreate(savedInstanceState);

        // Disable native Android WebView long-press text selection / ActionMode
        if (getBridge() != null && getBridge().getWebView() != null) {
            android.webkit.WebView wv = getBridge().getWebView();
            wv.setLongClickable(false);
            wv.setOnLongClickListener(v -> true);
            wv.setHapticFeedbackEnabled(false);
        }

        RestTimerManager.getInstance(this);
        WorkoutWidgetManager.updateAllWidgets(this);

        handleAutoStartIntent(getIntent());

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                ActivityCompat.requestPermissions(this, new String[]{Manifest.permission.POST_NOTIFICATIONS}, 101);
            }
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleAutoStartIntent(intent);
    }

    private void handleAutoStartIntent(Intent intent) {
        if (intent == null) return;
        if ("ch.duartesantos.opengym.ACTION_START_WORKOUT".equals(intent.getAction())
                || intent.getBooleanExtra("autoStart", false)) {
            WorkoutWidgetPlugin.notifyAutoStartWorkout(this);
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        RestTimerManager.getInstance(this).setAppInForeground(true);
        WorkoutWidgetManager.updateAllWidgets(this);
    }

    @Override
    public void onPause() {
        RestTimerManager.getInstance(this).setAppInForeground(false);
        super.onPause();
    }

    @Override
    public void onDestroy() {
        RestTimerManager.getInstance(this).setAppInForeground(false);
        super.onDestroy();
    }
}

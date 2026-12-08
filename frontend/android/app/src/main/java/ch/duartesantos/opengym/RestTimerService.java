package ch.duartesantos.opengym;

import android.app.Notification;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;

import androidx.annotation.Nullable;
import androidx.core.content.ContextCompat;

/**
 * Keeps the rest timer notification and floating overlay alive reliably even after
 * the user backgrounds or exits openGym from Android recents.
 */
public class RestTimerService extends Service {
    public static final String ACTION_START_FOREGROUND = "ch.duartesantos.opengym.SERVICE_START";
    public static final String ACTION_STOP_FOREGROUND = "ch.duartesantos.opengym.SERVICE_STOP";

    public static void start(Context context) {
        try {
            Intent intent = new Intent(context, RestTimerService.class).setAction(ACTION_START_FOREGROUND);
            ContextCompat.startForegroundService(context, intent);
        } catch (Exception e) {
            android.util.Log.e("RestTimerService", "Failed to start foreground service", e);
        }
    }

    public static void stop(Context context) {
        try {
            Intent intent = new Intent(context, RestTimerService.class).setAction(ACTION_STOP_FOREGROUND);
            context.stopService(intent);
        } catch (Exception e) {
            android.util.Log.e("RestTimerService", "Failed to stop foreground service", e);
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_STOP_FOREGROUND.equals(intent.getAction())) {
            stopSelfCleanly();
            return START_NOT_STICKY;
        }

        RestTimerManager manager = RestTimerManager.getInstance(this);
        Notification notification = manager.buildCurrentNotification();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(
                    RestTimerManager.NOTIFICATION_ID,
                    notification,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
            );
        } else {
            startForeground(RestTimerManager.NOTIFICATION_ID, notification);
        }

        return START_STICKY;
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        super.onTaskRemoved(rootIntent);
        // Swiping openGym out of Recents means app UI is no longer in foreground:
        // show floating overlay pill if permission is granted while timer continues.
        RestTimerManager.getInstance(this).setAppInForeground(false);
    }

    private void stopSelfCleanly() {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                stopForeground(STOP_FOREGROUND_REMOVE);
            } else {
                stopForeground(true);
            }
        } catch (Exception ignored) {}
        stopSelf();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}

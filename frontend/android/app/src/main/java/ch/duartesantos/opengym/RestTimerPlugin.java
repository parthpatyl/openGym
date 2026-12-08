package ch.duartesantos.opengym;

import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "RestTimerNative")
public class RestTimerPlugin extends Plugin {

    private RestTimerManager manager;

    @Override
    public void load() {
        super.load();
        manager = RestTimerManager.getInstance(getContext());
        manager.setActionListener(actionId -> {
            JSObject ret = new JSObject();
            ret.put("action", actionId);
            notifyListeners("onRestAction", ret);
        });
    }

    @PluginMethod
    public void startRest(PluginCall call) {
        int seconds = call.getInt("seconds", 90);
        String exercise = call.getString("exercise", "");
        String set = call.getString("set", "");
        String accentColor = call.getString("accentColor", "#30D158");
        manager.start(seconds, exercise, set, accentColor);
        call.resolve();
    }

    @PluginMethod
    public void addRest(PluginCall call) {
        int seconds = call.getInt("seconds", 15);
        manager.addSeconds(seconds);
        call.resolve();
    }

    @PluginMethod
    public void stopRest(PluginCall call) {
        manager.stop();
        call.resolve();
    }

    @PluginMethod
    public void getRestState(PluginCall call) {
        JSObject ret = new JSObject();
        boolean running = manager.isRunning();
        ret.put("running", running);
        ret.put("remaining", manager.getRemainingSeconds());
        ret.put("total", manager.getTotalDurationSec());
        ret.put("endsAt", manager.getEndsAtMs());
        ret.put("exercise", manager.getExerciseName());
        ret.put("set", manager.getSetInfo());
        ret.put("accentColor", manager.getAccentColor());
        ret.put("overlayGranted", FloatingTimerOverlay.canDraw(getContext()));
        ret.put("overlayEnabled", manager.isOverlayEnabled());
        call.resolve(ret);
    }

    @PluginMethod
    public void canDrawOverlays(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("granted", FloatingTimerOverlay.canDraw(getContext()));
        ret.put("enabled", manager.isOverlayEnabled());
        call.resolve(ret);
    }

    @PluginMethod
    public void requestOverlayPermission(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(getContext())) {
            try {
                Intent intent = new Intent(
                        Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                        Uri.parse("package:" + getContext().getPackageName())
                );
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(intent);
            } catch (Exception e) {
                call.reject("Could not open overlay permission settings", e);
                return;
            }
        }
        JSObject ret = new JSObject();
        ret.put("granted", FloatingTimerOverlay.canDraw(getContext()));
        call.resolve(ret);
    }

    @PluginMethod
    public void setOverlayEnabled(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", true));
        manager.setOverlayEnabled(enabled);
        JSObject ret = new JSObject();
        ret.put("enabled", manager.isOverlayEnabled());
        call.resolve(ret);
    }

    @PluginMethod
    public void setOverlayMinimized(PluginCall call) {
        boolean minimized = Boolean.TRUE.equals(call.getBoolean("minimized", false));
        manager.setOverlayMinimized(minimized);
        call.resolve();
    }
}

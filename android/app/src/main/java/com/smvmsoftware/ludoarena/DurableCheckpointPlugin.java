package com.smvmsoftware.ludoarena;

import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;
import android.view.View;
import android.view.Window;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Native Capacitor bridge for:
 * 1. `fsync`-backed atomic checkpoint storage mirrored with synchronous `SharedPreferences.commit()` (`P06.3`).
 * 2. Edge-to-edge Android 15/16 `WindowInsetsCompat` measurement in CSS `dp` (`P06.6`).
 * 3. System bar appearance & transient-bars immersive gameplay mode (`P06.6`).
 */
@CapacitorPlugin(name = "DurableCheckpoint")
public class DurableCheckpointPlugin extends Plugin {
    private static final String PREFS_GROUP = "CapacitorStorage";
    private DurableCheckpointStore store;

    @Override
    public void load() {
        super.load();
        this.store = new DurableCheckpointStore(getContext().getFilesDir());
    }

    private SharedPreferences getSharedPrefs() {
        return getContext().getSharedPreferences(PREFS_GROUP, Context.MODE_PRIVATE);
    }

    @PluginMethod
    public void getItem(PluginCall call) {
        String key = call.getString("key");
        if (key == null || key.isEmpty()) {
            call.reject("Missing key");
            return;
        }
        try {
            String atomicValue = store.read(key);
            if (atomicValue != null) {
                JSObject ret = new JSObject();
                ret.put("value", atomicValue);
                ret.put("source", "atomic-file");
                call.resolve(ret);
                return;
            }
            String prefValue = getSharedPrefs().getString(key, null);
            JSObject ret = new JSObject();
            ret.put("value", prefValue == null ? JSObject.NULL : prefValue);
            ret.put("source", prefValue == null ? "empty" : "shared-prefs");
            call.resolve(ret);
        } catch (Exception ex) {
            call.reject("Native read failed: " + ex.getMessage(), ex);
        }
    }

    @PluginMethod
    public void setItem(PluginCall call) {
        String key = call.getString("key");
        String value = call.getString("value");
        if (key == null || key.isEmpty() || value == null) {
            call.reject("Missing key or value");
            return;
        }
        try {
            store.writeAtomic(key, value);
            JSObject ret = new JSObject();
            ret.put("durable", true);
            call.resolve(ret);
        } catch (Exception ex) {
            call.reject("Native write failed: " + ex.getMessage(), ex);
        }
    }

    @PluginMethod
    public void removeItem(PluginCall call) {
        String key = call.getString("key");
        if (key == null || key.isEmpty()) {
            call.reject("Missing key");
            return;
        }
        try {
            // Clear any legacy fallback before deleting the authoritative file.
            boolean committed = getSharedPrefs().edit().remove(key).commit();
            if (!committed) {
                call.reject("SharedPreferences synchronous remove returned false");
                return;
            }
            store.remove(key);
            JSObject ret = new JSObject();
            ret.put("durable", true);
            call.resolve(ret);
        } catch (Exception ex) {
            call.reject("Native remove failed: " + ex.getMessage(), ex);
        }
    }

    @PluginMethod
    public void getSafeAreaInsets(PluginCall call) {
        Activity activity = getActivity();
        if (activity == null) {
            call.resolve(emptyInsets());
            return;
        }
        activity.runOnUiThread(() -> {
            View decor = activity.getWindow().getDecorView();
            WindowInsetsCompat rootInsets = ViewCompat.getRootWindowInsets(decor);
            if (rootInsets == null) {
                call.resolve(emptyInsets());
                return;
            }
            Insets safe = rootInsets.getInsets(
                WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
            );
            float density = Math.max(1f, activity.getResources().getDisplayMetrics().density);
            JSObject ret = new JSObject();
            ret.put("top", Math.round(safe.top / density));
            ret.put("right", Math.round(safe.right / density));
            ret.put("bottom", Math.round(safe.bottom / density));
            ret.put("left", Math.round(safe.left / density));
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void setSystemUiMode(PluginCall call) {
        final boolean darkSurface = Boolean.TRUE.equals(call.getBoolean("darkSurface", true));
        final boolean immersive = Boolean.TRUE.equals(call.getBoolean("immersive", false));
        Activity activity = getActivity();
        if (activity == null) {
            call.resolve();
            return;
        }
        activity.runOnUiThread(() -> {
            Window window = activity.getWindow();
            View decor = window.getDecorView();
            WindowCompat.setDecorFitsSystemWindows(window, false);
            WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, decor);
            // Dark surface -> light icons (isAppearanceLightStatusBars = false)
            controller.setAppearanceLightStatusBars(!darkSurface);
            controller.setAppearanceLightNavigationBars(!darkSurface);
            if (immersive) {
                controller.setSystemBarsBehavior(
                    WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                );
                controller.hide(WindowInsetsCompat.Type.systemBars());
            } else {
                controller.show(WindowInsetsCompat.Type.systemBars());
            }
            call.resolve();
        });
    }

    private JSObject emptyInsets() {
        JSObject ret = new JSObject();
        ret.put("top", 0);
        ret.put("right", 0);
        ret.put("bottom", 0);
        ret.put("left", 0);
        return ret;
    }
}

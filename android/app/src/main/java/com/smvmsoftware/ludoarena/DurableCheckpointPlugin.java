package com.smvmsoftware.ludoarena;

import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;
import android.net.Uri;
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
import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.Set;

/**
 * Hardened Native Capacitor bridge (`P06.3`, `P06.6`, `P08.06`, `P08.07`, `P08.12`).
 *
 * Security controls:
 * 1. Top-level WebView navigation lock (`shouldOverrideLoad`) permitting ONLY `https://localhost`.
 * 2. Verifies the configured local origin. Capacitor handles message origin and frame checks.
 * 3. Allows application keys and legacy migration keys, with Career selected by package ID.
 * 4. Sanitized error codes that never expose internal Android filesystem paths or stack traces.
 */
@CapacitorPlugin(name = "DurableCheckpoint")
public class DurableCheckpointPlugin extends Plugin {
    private static final String PREFS_GROUP = "CapacitorStorage";
    private static final int MAX_SAVE_BYTES = 512 * 1024;
    private static final int MAX_PREFS_BYTES = 16 * 1024;
    private static final int MAX_CAREER_BYTES = DurableCheckpointStore.MAX_VALUE_BYTES;

    private static final Set<String> SHARED_BRIDGE_KEYS = Collections.unmodifiableSet(
        new HashSet<>(Arrays.asList(
            "ludo-arena-save",
            "ludo-arena-prefs",
            "ludo-arena-theme",
            "ludo-arena-muted",
            "ludo-arena-native-migrated-v1"
        ))
    );

    private DurableCheckpointStore store;

    @Override
    public void load() {
        super.load();
        this.store = new DurableCheckpointStore(getContext().getFilesDir());
    }

    @Override
    public Boolean shouldOverrideLoad(Uri url) {
        return isLocalOrigin(url) ? null : true;
    }

    static boolean isAllowedBridgeKey(String key, String applicationId) {
        if ("com.smvmsoftware.ludoarena".equals(applicationId)) {
            return SHARED_BRIDGE_KEYS.contains(key) || "ludo-arena-career-personal".equals(key);
        }
        if ("com.smvmsoftware.ludoarena.commercial".equals(applicationId)) {
            return SHARED_BRIDGE_KEYS.contains(key) || "ludo-arena-career-commercial".equals(key);
        }
        return false;
    }

    static int maxBytesForKey(String key) {
        if ("ludo-arena-prefs".equals(key)) {
            return MAX_PREFS_BYTES;
        }
        if ("ludo-arena-save".equals(key)) {
            return MAX_SAVE_BYTES;
        }
        if (SHARED_BRIDGE_KEYS.contains(key)) {
            return 16;
        }
        return MAX_CAREER_BYTES;
    }

    private static boolean isLocalOrigin(Uri url) {
        return url != null && "https".equalsIgnoreCase(url.getScheme()) &&
            "localhost".equalsIgnoreCase(url.getHost()) && url.getUserInfo() == null &&
            (url.getPort() == -1 || url.getPort() == 443);
    }

    private boolean isConfiguredLocalOrigin() {
        String appUrl = getBridge() == null ? null : getBridge().getAppUrl();
        return appUrl != null && isLocalOrigin(Uri.parse(appUrl));
    }

    private SharedPreferences getSharedPrefs() {
        return getContext().getSharedPreferences(PREFS_GROUP, Context.MODE_PRIVATE);
    }

    @PluginMethod
    public void getItem(PluginCall call) {
        if (!isConfiguredLocalOrigin()) {
            call.reject("UNTRUSTED_BRIDGE_ORIGIN");
            return;
        }
        String key = call.getString("key");
        if (!isAllowedBridgeKey(key, BuildConfig.APPLICATION_ID)) {
            call.reject("INVALID_STORAGE_KEY");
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
            call.reject("NATIVE_READ_FAILED");
        }
    }

    @PluginMethod
    public void setItem(PluginCall call) {
        if (!isConfiguredLocalOrigin()) {
            call.reject("UNTRUSTED_BRIDGE_ORIGIN");
            return;
        }
        String key = call.getString("key");
        String value = call.getString("value");
        if (!isAllowedBridgeKey(key, BuildConfig.APPLICATION_ID) || value == null) {
            call.reject("INVALID_STORAGE_INPUT");
            return;
        }
        int limit = maxBytesForKey(key);
        if (value.length() > limit || (value.length() * 3 > limit &&
                value.getBytes(java.nio.charset.StandardCharsets.UTF_8).length > limit)) {
            call.reject("PAYLOAD_TOO_LARGE");
            return;
        }
        try {
            store.writeAtomic(key, value);
            JSObject ret = new JSObject();
            ret.put("durable", true);
            call.resolve(ret);
        } catch (IllegalArgumentException ex) {
            call.reject("INVALID_STORAGE_INPUT");
        } catch (Exception ex) {
            call.reject("NATIVE_WRITE_FAILED");
        }
    }

    @PluginMethod
    public void removeItem(PluginCall call) {
        if (!isConfiguredLocalOrigin()) {
            call.reject("UNTRUSTED_BRIDGE_ORIGIN");
            return;
        }
        String key = call.getString("key");
        if (!isAllowedBridgeKey(key, BuildConfig.APPLICATION_ID)) {
            call.reject("INVALID_STORAGE_KEY");
            return;
        }
        try {
            boolean committed = getSharedPrefs().edit().remove(key).commit();
            if (!committed) {
                call.reject("NATIVE_REMOVE_FAILED");
                return;
            }
            store.remove(key);
            JSObject ret = new JSObject();
            ret.put("durable", true);
            call.resolve(ret);
        } catch (Exception ex) {
            call.reject("NATIVE_REMOVE_FAILED");
        }
    }

    @PluginMethod
    public void getSafeAreaInsets(PluginCall call) {
        if (!isConfiguredLocalOrigin()) {
            call.reject("UNTRUSTED_BRIDGE_ORIGIN");
            return;
        }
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
        if (!isConfiguredLocalOrigin()) {
            call.reject("UNTRUSTED_BRIDGE_ORIGIN");
            return;
        }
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

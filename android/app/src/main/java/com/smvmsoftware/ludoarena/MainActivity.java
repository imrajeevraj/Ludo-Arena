package com.smvmsoftware.ludoarena;

import android.os.Bundle;
import android.view.View;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;
import java.util.Locale;

/**
 * Ludo Arena — Native Android Host Activity (`P06.1`, `P06.4`, `P06.6`, `P06.11`, `P08.06`).
 *
 * Responsibilities:
 * 1. Registers `DurableCheckpointPlugin` prior to Capacitor Bridge initialization.
 * 2. Configures Android 15/16 edge-to-edge display (`setDecorFitsSystemWindows(false)`) and
 *    forwards exact `systemBars | displayCutout` insets in CSS `dp` to `--native-safe-*` custom
 *    properties on `document.documentElement` without padding the native WebView container.
 * 3. Enforces WebView defense-in-depth (`allowFileAccess = false`, `allowContentAccess = false`,
 *    `allowFileAccessFromFileURLs = false`, `allowUniversalAccessFromFileURLs = false`,
 *    `MIXED_CONTENT_NEVER_ALLOW`, multi-window/popup creation disabled, and WebView DevTools
 *    restricted strictly to `BuildConfig.DEBUG`).
 */
public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(DurableCheckpointPlugin.class);
        super.onCreate(savedInstanceState);

        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        configureSecureWebView();
        installWindowInsetsCssBridge();
    }

    private void configureSecureWebView() {
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
        if (getBridge() == null || getBridge().getWebView() == null) {
            return;
        }
        WebView webView = getBridge().getWebView();
        WebSettings settings = webView.getSettings();
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setGeolocationEnabled(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        settings.setSaveFormData(false);
        settings.setMediaPlaybackRequiresUserGesture(false);
    }

    private void installWindowInsetsCssBridge() {
        if (getBridge() == null || getBridge().getWebView() == null) {
            return;
        }
        final WebView webView = getBridge().getWebView();
        ViewCompat.setOnApplyWindowInsetsListener(webView, (View view, WindowInsetsCompat windowInsets) -> {
            Insets safe = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
            );
            float density = Math.max(1f, getResources().getDisplayMetrics().density);
            int topDp = Math.round(safe.top / density);
            int rightDp = Math.round(safe.right / density);
            int bottomDp = Math.round(safe.bottom / density);
            int leftDp = Math.round(safe.left / density);

            String js = String.format(
                Locale.US,
                "(function(){var r=document.documentElement;if(r){" +
                    "r.style.setProperty('--native-safe-top','%dpx');" +
                    "r.style.setProperty('--native-safe-right','%dpx');" +
                    "r.style.setProperty('--native-safe-bottom','%dpx');" +
                    "r.style.setProperty('--native-safe-left','%dpx');" +
                    "}})();",
                topDp, rightDp, bottomDp, leftDp
            );
            webView.post(() -> webView.evaluateJavascript(js, null));
            // Consume zero native padding on the WebView itself so CSS max(env(...), var(--native-safe-*))
            // applies insets exactly once.
            return WindowInsetsCompat.CONSUMED;
        });
    }
}

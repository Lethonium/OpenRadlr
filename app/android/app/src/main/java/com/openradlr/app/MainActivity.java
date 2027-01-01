package com.openradlr.app;

import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.activity.SystemBarStyle;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Draw under the system bars on every Android version, as Android 15 always does;
        // the page keeps clear of them through the safe-area insets SystemBars hands it.
        // The app is always dark, so both bars get light icons and no scrim.
        // Only after super.onCreate: the decor must be built with the app theme, not the splash's.
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this, SystemBarStyle.dark(Color.TRANSPARENT), SystemBarStyle.dark(Color.TRANSPARENT));
    }

    @Override
    protected void load() {
        // Set this before the bridge loads its first page, including that first request.
        // Use the built package's version; syncing Capacitor must not freeze an old build number.
        WebView webView = findViewById(com.getcapacitor.android.R.id.webview);
        String suffix = " OpenRadlr/" + BuildConfig.VERSION_NAME + " (android; build/" + BuildConfig.VERSION_CODE + ")";
        webView.getSettings().setUserAgentString(webView.getSettings().getUserAgentString() + suffix);
        registerPlugin(com.openradlr.app.ride.BackgroundRidePlugin.class);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            registerPlugin(com.openradlr.app.peloton.PelotonBikePlugin.class);
        }
        super.load();
        if (BuildConfig.BUNDLED_PREVIEW) com.openradlr.app.preview.BundledPreview.install(bridge);
        // Ride visibility is controlled by SystemBars from the client. Keep edge
        // swipes available while hidden, without forcing fullscreen on the menu.
        WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView())
            .setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
    }
}

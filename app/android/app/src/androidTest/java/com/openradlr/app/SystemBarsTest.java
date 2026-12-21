package com.openradlr.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.res.Configuration;
import android.view.View;
import android.view.ViewTreeObserver;
import android.view.Window;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.lifecycle.Lifecycle;
import androidx.test.core.app.ActivityScenario;
import androidx.test.core.app.ApplicationProvider;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.junit.Test;
import org.junit.runner.RunWith;

/** Device checks for the start screen's real system-bar appearance. */
@RunWith(AndroidJUnit4.class)
public class SystemBarsTest {
    @Test
    public void startScreenKeepsTheStatusBarVisible() throws Exception {
        try (ActivityScenario<MainActivity> scenario = ActivityScenario.launch(MainActivity.class)) {
            assertStatusBarVisible(scenario, Configuration.ORIENTATION_UNDEFINED);
        }
    }

    @Test
    public void startScreenDrawsBehindTheStatusBarWithLightSystemIcons() throws Exception {
        try (ActivityScenario<MainActivity> scenario = ActivityScenario.launch(MainActivity.class)) {
            scenario.onActivity(activity -> {
                View decor = activity.getWindow().getDecorView();
                assertEquals("The island must extend under the status icons", 0, decor.getPaddingTop());
                assertFalse(WindowCompat.getInsetsController(activity.getWindow(), decor).isAppearanceLightStatusBars());
            });
        }
    }

    @Test
    public void appDrawsEdgeToEdgeOnEveryAndroidVersion() throws Exception {
        // Android 15 forces edge-to-edge; older versions only draw under the bars when asked.
        // The page then sits where the insets put it: at the top of the decor, or below its
        // padding where an old WebView cannot read the safe area itself.
        // Launch as the home screen does: only then does Android show the splash theme first.
        Intent launch = new Intent(Intent.ACTION_MAIN)
            .addCategory(Intent.CATEGORY_LAUNCHER)
            .setClass(ApplicationProvider.getApplicationContext(), MainActivity.class);
        try (ActivityScenario<MainActivity> scenario = ActivityScenario.launch(launch)) {
            scenario.onActivity(activity -> {
                View decor = activity.getWindow().getDecorView();
                int[] decorAt = new int[2];
                int[] pageAt = new int[2];
                decor.getLocationOnScreen(decorAt);
                activity.findViewById(com.getcapacitor.android.R.id.webview).getLocationOnScreen(pageAt);
                assertEquals("Only the insets may move the page below the status bar",
                    decorAt[1] + decor.getPaddingTop(), pageAt[1]);
                assertFalse("Nothing may cover the page's top, such as the splash theme's title bar",
                    activity.getWindow().hasFeature(Window.FEATURE_ACTION_BAR));
            });
        }
    }

    @Test
    public void statusBarStaysVisibleAfterReturningToTheStartScreen() throws Exception {
        try (ActivityScenario<MainActivity> scenario = ActivityScenario.launch(MainActivity.class)) {
            scenario.moveToState(Lifecycle.State.CREATED);
            scenario.moveToState(Lifecycle.State.RESUMED);
            assertStatusBarVisible(scenario, Configuration.ORIENTATION_UNDEFINED);
        }
    }

    @Test
    public void startScreenKeepsItsStatusBarInLandscape() throws Exception {
        try (ActivityScenario<MainActivity> scenario = ActivityScenario.launch(MainActivity.class)) {
            scenario.onActivity(activity -> activity.setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE));
            try {
                assertStatusBarVisible(scenario, Configuration.ORIENTATION_LANDSCAPE);
            } finally {
                scenario.onActivity(activity -> activity.setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED));
            }
        }
    }

    private static void assertStatusBarVisible(ActivityScenario<MainActivity> scenario, int orientation) throws Exception {
        CountDownLatch visible = new CountDownLatch(1);
        scenario.onActivity(activity -> {
            View decor = activity.getWindow().getDecorView();
            decor.getViewTreeObserver().addOnPreDrawListener(new ViewTreeObserver.OnPreDrawListener() {
                @Override
                public boolean onPreDraw() {
                    WindowInsetsCompat insets = ViewCompat.getRootWindowInsets(decor);
                    if ((orientation == Configuration.ORIENTATION_UNDEFINED
                            || activity.getResources().getConfiguration().orientation == orientation)
                        && insets != null && insets.isVisible(WindowInsetsCompat.Type.statusBars())) {
                        decor.getViewTreeObserver().removeOnPreDrawListener(this);
                        visible.countDown();
                    }
                    return true;
                }
            });
            decor.invalidate();
        });
        assertTrue("The start screen should show Android's status bar", visible.await(5, TimeUnit.SECONDS));
    }
}

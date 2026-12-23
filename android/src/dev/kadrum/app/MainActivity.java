package dev.kadrum.app;

import android.app.Activity;
import android.app.UiModeManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Typeface;
import android.net.ConnectivityManager;
import android.net.NetworkInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.InputDevice;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.TextView;
import android.widget.Toast;

import java.util.Locale;

public class MainActivity extends Activity {
    private static final String HOME_URL = BuildConfig.KADRUM_URL;
    private static final String HOME_HOST = Uri.parse(HOME_URL).getHost();
    private static final int APP_CACHE_EPOCH = 6;
    private boolean pendingSwPurge = false;
    private WebView webView;
    private FrameLayout root;
    private View splash;
    private View customView;
    private WebChromeClient.CustomViewCallback customViewCallback;
    private long lastBackPress = 0L;
    private long lastGameExitTap = 0L;
    private long lastStickNavAt = 0L;
    private int lastStickDir = 0; // 1=up, 2=down, 3=left, 4=right
    private boolean selectDown = false;
    private boolean startDown = false;
    private boolean lbDown = false;
    private boolean rbDown = false;
    private boolean isTv = false;
    private volatile boolean playingGame = false;

    // Live hardware gamepad state bridged into games (works even when Android WebView blocks cross-origin getGamepads)
    private final float[] padAxes = new float[4];
    private int padMask = 0;
    private int lastSentMask = -1;
    private String lastSentAxes = "";

    // Must be public so Android WebView's @JavascriptInterface bridge exposes setPlaying() to JS.
    public final class KadrumBridge {
        @JavascriptInterface
        public void setPlaying(final boolean active) {
            playingGame = active;
            runOnUiThread(() -> {
                if (!active) {
                    resetPadState();
                } else {
                    lastSentMask = -1;
                    lastSentAxes = "";
                    if (webView != null) webView.requestFocus();
                }
            });
        }
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        UiModeManager uiMode = (UiModeManager) getSystemService(UI_MODE_SERVICE);
        isTv = uiMode != null && uiMode.getCurrentModeType() == Configuration.UI_MODE_TYPE_TELEVISION;

        root = new FrameLayout(this);
        root.setBackgroundColor(Color.parseColor("#120e0b"));
        setContentView(root);
        applyImmersive();

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#120e0b"));
        webView.setLayerType(View.LAYER_TYPE_HARDWARE, null);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.setFocusable(true);
        webView.setFocusableInTouchMode(true);
        webView.setLayoutParams(new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        ));

        // Clear stale HTTP disk cache & old Service Worker CacheStorage once per APK upgrade.
        SharedPreferences prefs = getSharedPreferences("kadrum_app", MODE_PRIVATE);
        if (prefs.getInt("cache_epoch", 0) < APP_CACHE_EPOCH) {
            webView.clearCache(true);
            pendingSwPurge = true;
            prefs.edit().putInt("cache_epoch", APP_CACHE_EPOCH).apply();
        }

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setCacheMode(isOnline() ? WebSettings.LOAD_DEFAULT : WebSettings.LOAD_CACHE_ELSE_NETWORK);
        s.setUserAgentString(s.getUserAgentString() + (isTv ? " KadrumTV/1.2" : " KadrumAndroid/1.2"));

        webView.addJavascriptInterface(new KadrumBridge(), "KadrumNative");

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String host = uri.getHost();
                if (host != null && HOME_HOST != null && (host.equals(HOME_HOST) || host.endsWith("." + HOME_HOST))) {
                    return false;
                }
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                } catch (Exception ignored) { }
                return true;
            }

            @Override
            public void onPageStarted(WebView view, String url, Bitmap favicon) {
                playingGame = url != null && url.contains("#play");
                if (!playingGame) resetPadState();
            }

            @Override
            public void onPageCommitVisible(WebView view, String url) {
                hideSplash();
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                hideSplash();
                String extra = "";
                if (pendingSwPurge) {
                    pendingSwPurge = false;
                    extra = "if('caches' in window){caches.keys().then(function(k){return Promise.all(k.filter(function(n){return n.indexOf('kadrum-directory-shell-')===0&&n!=='kadrum-directory-shell-v14';}).map(function(n){return caches.delete(n);}));});}";
                }
                view.evaluateJavascript(
                    "document.documentElement.classList.add('kadrum-app','tv-ui');"
                        + extra
                        + (isTv ? "window.__kadrumNav&&window.__kadrumNav('init');" : ""),
                    null
                );
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) {
                    hideSplash();
                    String html = "<!doctype html><meta name=viewport content='width=device-width,initial-scale=1'>"
                        + "<body style='margin:0;height:100vh;display:grid;place-items:center;background:#120e0b;color:#f3e7cf;font-family:sans-serif;text-align:center'>"
                        + "<div><h1 style='margin:0 0 12px;letter-spacing:.08em'>KADRUM</h1>"
                        + "<p style='opacity:.75;margin:0 0 24px'>No connection to Kadrum</p>"
                        + "<button autofocus onclick=\"location.href='" + HOME_URL + "'\" style='padding:14px 32px;font-size:18px;font-weight:700;background:#f0b95b;color:#120e0b;border:0;border-radius:10px'>Retry</button>"
                        + "</div></body>";
                    view.loadDataWithBaseURL(HOME_URL, html, "text/html", "utf-8", null);
                }
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onShowCustomView(View view, CustomViewCallback callback) {
                if (customView != null) {
                    callback.onCustomViewHidden();
                    return;
                }
                customView = view;
                customViewCallback = callback;
                webView.setVisibility(View.GONE);
                root.addView(customView, new FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.MATCH_PARENT
                ));
                applyImmersive();
            }

            @Override
            public void onHideCustomView() {
                if (customView == null) return;
                root.removeView(customView);
                customView = null;
                if (customViewCallback != null) customViewCallback.onCustomViewHidden();
                customViewCallback = null;
                webView.setVisibility(View.VISIBLE);
                webView.requestFocus();
                applyImmersive();
            }
        });

        root.addView(webView);

        // Instant native splash overlay so launch feels immediate while cached store paints.
        FrameLayout splashBox = new FrameLayout(this);
        splashBox.setBackgroundColor(Color.parseColor("#120e0b"));
        TextView brand = new TextView(this);
        brand.setText("KADRUM");
        brand.setTextColor(Color.parseColor("#ffcf72"));
        brand.setTypeface(Typeface.SERIF, Typeface.BOLD);
        brand.setTextSize(TypedValue.COMPLEX_UNIT_SP, 34);
        brand.setLetterSpacing(0.18f);
        brand.setGravity(Gravity.CENTER);
        splashBox.addView(brand, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        ));
        splash = splashBox;
        root.addView(splash, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        ));

        webView.requestFocus();
        webView.loadUrl(initialUrl(getIntent()));
    }

    private void hideSplash() {
        if (splash == null) return;
        final View s = splash;
        splash = null;
        s.animate().alpha(0f).setDuration(180).withEndAction(() -> root.removeView(s)).start();
    }

    @SuppressWarnings("deprecation")
    private boolean isOnline() {
        try {
            ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
            NetworkInfo info = cm != null ? cm.getActiveNetworkInfo() : null;
            return info != null && info.isConnected();
        } catch (Exception ignored) {
            return true;
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        String url = initialUrl(intent);
        if (webView != null && url != null) webView.loadUrl(url);
    }

    private String initialUrl(Intent intent) {
        if (intent != null && Intent.ACTION_VIEW.equals(intent.getAction()) && intent.getData() != null) {
            Uri uri = intent.getData();
            String host = uri.getHost();
            if ("https".equals(uri.getScheme()) && host != null && HOME_HOST != null && host.equals(HOME_HOST)) {
                return uri.toString();
            }
        }
        return HOME_URL;
    }

    private static boolean isGamepadEvent(KeyEvent event) {
        int src = event.getSource();
        return (src & InputDevice.SOURCE_GAMEPAD) == InputDevice.SOURCE_GAMEPAD
            || (src & InputDevice.SOURCE_JOYSTICK) == InputDevice.SOURCE_JOYSTICK;
    }

    private boolean isPlayingGame() {
        if (playingGame) return true;
        String url = webView != null ? webView.getUrl() : null;
        return url != null && url.contains("#play");
    }

    private void resetPadState() {
        padAxes[0] = padAxes[1] = padAxes[2] = padAxes[3] = 0f;
        padMask = 0;
        lastSentMask = -1;
        lastSentAxes = "";
    }

    private void pushPadState() {
        if (webView == null) return;
        String ax = String.format(Locale.US, "[%.2f,%.2f,%.2f,%.2f]", padAxes[0], padAxes[1], padAxes[2], padAxes[3]);
        if (padMask == lastSentMask && ax.equals(lastSentAxes)) return;
        lastSentMask = padMask;
        lastSentAxes = ax;
        webView.evaluateJavascript("window.__kadrumHostPad&&window.__kadrumHostPad(" + ax + "," + padMask + ")", null);
    }

    private static float dz(float v) {
        return Math.abs(v) > 0.12f ? Math.max(-1f, Math.min(1f, v)) : 0f;
    }

    private static int keyToPadBit(int code) {
        switch (code) {
            case KeyEvent.KEYCODE_BUTTON_A:
            case KeyEvent.KEYCODE_BUTTON_1:
            case KeyEvent.KEYCODE_DPAD_CENTER: return 0;
            case KeyEvent.KEYCODE_BUTTON_B:
            case KeyEvent.KEYCODE_BUTTON_2: return 1;
            case KeyEvent.KEYCODE_BUTTON_X:
            case KeyEvent.KEYCODE_BUTTON_3: return 2;
            case KeyEvent.KEYCODE_BUTTON_Y:
            case KeyEvent.KEYCODE_BUTTON_4: return 3;
            case KeyEvent.KEYCODE_BUTTON_L1:
            case KeyEvent.KEYCODE_BUTTON_5: return 4;
            case KeyEvent.KEYCODE_BUTTON_R1:
            case KeyEvent.KEYCODE_BUTTON_6: return 5;
            case KeyEvent.KEYCODE_BUTTON_L2:
            case KeyEvent.KEYCODE_BUTTON_7: return 6;
            case KeyEvent.KEYCODE_BUTTON_R2:
            case KeyEvent.KEYCODE_BUTTON_8: return 7;
            case KeyEvent.KEYCODE_BUTTON_SELECT:
            case KeyEvent.KEYCODE_BUTTON_9: return 8;
            case KeyEvent.KEYCODE_BUTTON_START:
            case KeyEvent.KEYCODE_BUTTON_10: return 9;
            case KeyEvent.KEYCODE_BUTTON_THUMBL: return 10;
            case KeyEvent.KEYCODE_BUTTON_THUMBR: return 11;
            case KeyEvent.KEYCODE_DPAD_UP: return 12;
            case KeyEvent.KEYCODE_DPAD_DOWN: return 13;
            case KeyEvent.KEYCODE_DPAD_LEFT: return 14;
            case KeyEvent.KEYCODE_DPAD_RIGHT: return 15;
            case KeyEvent.KEYCODE_BUTTON_MODE: return 16;
            default: return -1;
        }
    }

    private void exitRunningGame() {
        playingGame = false;
        resetPadState();
        if (webView != null) {
            webView.evaluateJavascript(
                "(function(){var d=document.querySelector('dialog[data-player][open]');if(d){d.close();if(location.hash==='#play')history.back();return;}if(history.length>1)history.back();else location.href='/';})()",
                null
            );
        }
    }

    private void navJs(String cmd) {
        if (webView == null) return;
        webView.evaluateJavascript("window.__kadrumNav&&window.__kadrumNav('" + cmd + "')", null);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            applyImmersive();
            if (webView != null) webView.requestFocus();
        }
    }

    @Override
    public boolean dispatchGenericMotionEvent(MotionEvent event) {
        if (((event.getSource() & InputDevice.SOURCE_CLASS_JOYSTICK) != 0
                || (event.getSource() & InputDevice.SOURCE_GAMEPAD) == InputDevice.SOURCE_GAMEPAD)
            && event.getAction() == MotionEvent.ACTION_MOVE) {
            float ax = event.getAxisValue(MotionEvent.AXIS_X);
            float ay = event.getAxisValue(MotionEvent.AXIS_Y);
            float rx = event.getAxisValue(MotionEvent.AXIS_Z);
            if (Math.abs(rx) < 0.05f) rx = event.getAxisValue(MotionEvent.AXIS_RX);
            float ry = event.getAxisValue(MotionEvent.AXIS_RZ);
            if (Math.abs(ry) < 0.05f) ry = event.getAxisValue(MotionEvent.AXIS_RY);
            float hx = event.getAxisValue(MotionEvent.AXIS_HAT_X);
            float hy = event.getAxisValue(MotionEvent.AXIS_HAT_Y);
            float lt = Math.max(event.getAxisValue(MotionEvent.AXIS_LTRIGGER), event.getAxisValue(MotionEvent.AXIS_BRAKE));
            float rt = Math.max(event.getAxisValue(MotionEvent.AXIS_RTRIGGER), event.getAxisValue(MotionEvent.AXIS_GAS));

            if (isPlayingGame()) {
                padAxes[0] = dz(ax);
                padAxes[1] = dz(ay);
                padAxes[2] = dz(rx);
                padAxes[3] = dz(ry);
                padMask = (padMask & ~((1 << 6) | (1 << 7) | (1 << 12) | (1 << 13) | (1 << 14) | (1 << 15)));
                if (lt > 0.35f) padMask |= (1 << 6);
                if (rt > 0.35f) padMask |= (1 << 7);
                if (hy < -0.5f) padMask |= (1 << 12);
                if (hy > 0.5f) padMask |= (1 << 13);
                if (hx < -0.5f) padMask |= (1 << 14);
                if (hx > 0.5f) padMask |= (1 << 15);
                pushPadState();
                return true;
            }

            if (customView == null) {
                float x = Math.abs(hx) > 0.45f ? hx : (Math.abs(ax) > 0.45f ? ax : 0f);
                float y = Math.abs(hy) > 0.45f ? hy : (Math.abs(ay) > 0.45f ? ay : 0f);

                int dir = 0;
                if (Math.abs(y) >= Math.abs(x) && Math.abs(y) > 0.45f) {
                    dir = y < 0 ? 1 : 2;
                } else if (Math.abs(x) > 0.45f) {
                    dir = x < 0 ? 3 : 4;
                }

                if (dir == 0) {
                    lastStickDir = 0;
                    lastStickNavAt = 0L;
                    return true;
                }

                long now = SystemClock.uptimeMillis();
                if (dir != lastStickDir || now - lastStickNavAt >= 180L) {
                    lastStickDir = dir;
                    lastStickNavAt = now;
                    switch (dir) {
                        case 1: navJs("up"); break;
                        case 2: navJs("down"); break;
                        case 3: navJs("left"); break;
                        case 4: navJs("right"); break;
                    }
                }
                return true;
            }
        }
        return super.dispatchGenericMotionEvent(event);
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        int code = event.getKeyCode();
        int action = event.getAction();
        boolean playing = isPlayingGame();

        // Track chords so Xbox/PS/8BitDo players can always exit a game from the couch:
        // View + Menu (Select/Back + Start), LB + RB + Start, Guide button, or double-tap View/Back.
        if (code == KeyEvent.KEYCODE_BUTTON_SELECT || (code == KeyEvent.KEYCODE_BACK && isGamepadEvent(event))) {
            selectDown = (action == KeyEvent.ACTION_DOWN);
        }
        if (code == KeyEvent.KEYCODE_BUTTON_START || code == KeyEvent.KEYCODE_MENU) {
            startDown = (action == KeyEvent.ACTION_DOWN);
        }
        if (code == KeyEvent.KEYCODE_BUTTON_L1) lbDown = (action == KeyEvent.ACTION_DOWN);
        if (code == KeyEvent.KEYCODE_BUTTON_R1) rbDown = (action == KeyEvent.ACTION_DOWN);

        if (playing && action == KeyEvent.ACTION_DOWN) {
            if (code == KeyEvent.KEYCODE_BUTTON_MODE
                || (selectDown && startDown)
                || (lbDown && rbDown && startDown)) {
                selectDown = startDown = lbDown = rbDown = false;
                exitRunningGame();
                return true;
            }
            if (code == KeyEvent.KEYCODE_BUTTON_SELECT || (code == KeyEvent.KEYCODE_BACK && isGamepadEvent(event))) {
                if (event.getRepeatCount() == 0) {
                    long now = System.currentTimeMillis();
                    if (now - lastGameExitTap < 2500L) {
                        lastGameExitTap = 0L;
                        exitRunningGame();
                    } else {
                        lastGameExitTap = now;
                        Toast.makeText(this, "Press View again to exit game", Toast.LENGTH_SHORT).show();
                    }
                }
                return true;
            }
        }

        // Inside a game: stream controller buttons straight into the game's SDK bridge and consume them
        // so Android WebView focus navigation never steals D-pad/A/B away from the game canvas.
        if (playing) {
            int bit = keyToPadBit(code);
            if (bit < 0 && code == KeyEvent.KEYCODE_ENTER && (isGamepadEvent(event) || isTv)) bit = 0;
            if (bit >= 0) {
                if (action == KeyEvent.ACTION_DOWN) padMask |= (1 << bit);
                else if (action == KeyEvent.ACTION_UP) padMask &= ~(1 << bit);
                pushPadState();
                return true;
            }
            if (code == KeyEvent.KEYCODE_BACK) {
                if (action == KeyEvent.ACTION_DOWN) exitRunningGame();
                return true;
            }
            return super.dispatchKeyEvent(event);
        }

        // Outside a game (Kadrum Store / Library / Detail menus): drive the console selection cursor directly.
        if (customView == null) {
            String navCmd = null;
            switch (code) {
                case KeyEvent.KEYCODE_DPAD_UP: navCmd = "up"; break;
                case KeyEvent.KEYCODE_DPAD_DOWN: navCmd = "down"; break;
                case KeyEvent.KEYCODE_DPAD_LEFT: navCmd = "left"; break;
                case KeyEvent.KEYCODE_DPAD_RIGHT: navCmd = "right"; break;
                case KeyEvent.KEYCODE_DPAD_CENTER:
                case KeyEvent.KEYCODE_BUTTON_A:
                case KeyEvent.KEYCODE_BUTTON_1: navCmd = "ok"; break;
                case KeyEvent.KEYCODE_ENTER:
                    if (isGamepadEvent(event) || isTv) navCmd = "ok";
                    break;
                case KeyEvent.KEYCODE_BUTTON_B:
                case KeyEvent.KEYCODE_BUTTON_2: navCmd = "back"; break;
                case KeyEvent.KEYCODE_BUTTON_L1:
                case KeyEvent.KEYCODE_BUTTON_5: navCmd = "prevTab"; break;
                case KeyEvent.KEYCODE_BUTTON_R1:
                case KeyEvent.KEYCODE_BUTTON_6: navCmd = "nextTab"; break;
                default: break;
            }
            if (navCmd != null) {
                if (action == KeyEvent.ACTION_DOWN) {
                    boolean repeatable = "up".equals(navCmd) || "down".equals(navCmd) || "left".equals(navCmd) || "right".equals(navCmd);
                    if (repeatable || event.getRepeatCount() == 0) {
                        navJs(navCmd);
                    }
                }
                return true;
            }
        }

        if (code == KeyEvent.KEYCODE_BACK) {
            if (action == KeyEvent.ACTION_DOWN) {
                if (customView != null && customViewCallback != null) {
                    customViewCallback.onCustomViewHidden();
                    return true;
                }
                if (webView != null && webView.canGoBack()) {
                    webView.goBack();
                    return true;
                }
                long now = System.currentTimeMillis();
                if (now - lastBackPress < 2000L) {
                    finish();
                } else {
                    lastBackPress = now;
                    Toast.makeText(this, "Press Back again to exit Kadrum", Toast.LENGTH_SHORT).show();
                }
            }
            return true;
        }
        return super.dispatchKeyEvent(event);
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (webView != null) webView.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) {
            webView.onResume();
            webView.requestFocus();
        }
        applyImmersive();
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            root.removeView(webView);
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    @SuppressWarnings("deprecation")
    private void applyImmersive() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            WindowInsetsController c = getWindow().getInsetsController();
            if (c != null) {
                c.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            }
        } else {
            getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                | View.SYSTEM_UI_FLAG_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
            );
        }
    }
}

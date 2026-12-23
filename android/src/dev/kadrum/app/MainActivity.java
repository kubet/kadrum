package dev.kadrum.app;

import android.app.Activity;
import android.app.UiModeManager;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.InputDevice;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

public class MainActivity extends Activity {
    private static final String HOME_URL = BuildConfig.KADRUM_URL;
    private static final String HOME_HOST = Uri.parse(HOME_URL).getHost();
    private WebView webView;
    private FrameLayout root;
    private View customView;
    private WebChromeClient.CustomViewCallback customViewCallback;
    private long lastBackPress = 0L;
    private long lastStickNavAt = 0L;
    private int lastStickDir = 0; // 1=up, 2=down, 3=left, 4=right
    private boolean selectDown = false;
    private boolean startDown = false;
    private boolean isTv = false;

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
        s.setUserAgentString(s.getUserAgentString() + (isTv ? " KadrumTV/1.1" : " KadrumAndroid/1.1"));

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
            public void onPageFinished(WebView view, String url) {
                view.evaluateJavascript(
                    "document.documentElement.classList.add('kadrum-app','tv-ui');"
                        + (isTv ? "window.__kadrumNav&&window.__kadrumNav('init');" : ""),
                    null
                );
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) {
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
        webView.requestFocus();
        webView.loadUrl(initialUrl(getIntent()));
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
        String url = webView != null ? webView.getUrl() : null;
        return url != null && url.contains("#play");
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
        if (!isPlayingGame()
            && customView == null
            && (event.getSource() & InputDevice.SOURCE_JOYSTICK) != 0
            && event.getAction() == MotionEvent.ACTION_MOVE) {
            float ax = event.getAxisValue(MotionEvent.AXIS_X);
            float ay = event.getAxisValue(MotionEvent.AXIS_Y);
            float hx = event.getAxisValue(MotionEvent.AXIS_HAT_X);
            float hy = event.getAxisValue(MotionEvent.AXIS_HAT_Y);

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
        return super.dispatchGenericMotionEvent(event);
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        int code = event.getKeyCode();
        int action = event.getAction();
        boolean playing = isPlayingGame();

        // Track Select + Start chord or Guide button so players can always exit a running game from the couch.
        if (code == KeyEvent.KEYCODE_BUTTON_SELECT) selectDown = (action == KeyEvent.ACTION_DOWN);
        if (code == KeyEvent.KEYCODE_BUTTON_START) startDown = (action == KeyEvent.ACTION_DOWN);
        if (playing && action == KeyEvent.ACTION_DOWN) {
            if (code == KeyEvent.KEYCODE_BUTTON_MODE || (selectDown && startDown)) {
                selectDown = false;
                startDown = false;
                if (webView != null && webView.canGoBack()) {
                    webView.goBack();
                    return true;
                }
            }
        }

        // Inside a game: forward all controller buttons and sticks straight to the game iframe.
        if (playing) {
            if (code == KeyEvent.KEYCODE_BUTTON_B || (code == KeyEvent.KEYCODE_BACK && isGamepadEvent(event))) {
                return super.dispatchKeyEvent(event);
            }
            if (code == KeyEvent.KEYCODE_BACK) {
                if (action == KeyEvent.ACTION_DOWN && webView != null && webView.canGoBack()) {
                    webView.goBack();
                }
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
                case KeyEvent.KEYCODE_BUTTON_A: navCmd = "ok"; break;
                case KeyEvent.KEYCODE_ENTER:
                    if (isGamepadEvent(event) || isTv) navCmd = "ok";
                    break;
                case KeyEvent.KEYCODE_BUTTON_B: navCmd = "back"; break;
                case KeyEvent.KEYCODE_BUTTON_L1: navCmd = "prevTab"; break;
                case KeyEvent.KEYCODE_BUTTON_R1: navCmd = "nextTab"; break;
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

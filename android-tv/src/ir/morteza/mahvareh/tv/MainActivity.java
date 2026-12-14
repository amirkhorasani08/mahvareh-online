package ir.morteza.mahvareh.tv;

import android.app.Activity;
import android.app.DownloadManager;
import android.app.PictureInPictureParams;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.util.Rational;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.util.HashMap;
import java.util.Map;

/**
 * Mahvareh Online for Android: a full-screen WebView around the web app
 * (always the latest version from GitHub Pages), plus what a browser
 * tab can't do well on Android:
 *  - recordings are written straight into the gallery (Movies/Mahvareh)
 *    through the MahvarehAndroid JS bridge instead of a blob download;
 *  - real fullscreen video, back button, picture-in-picture.
 */
public class MainActivity extends Activity {
    static final String APP_URL = "https://amirkhorasani08.github.io/online-satellite/tv/?android=1";
    static final String APP_HOST = "amirkhorasani08.github.io";

    private WebView web;
    private FrameLayout root;
    private View customView;
    private WebChromeClient.CustomViewCallback customCallback;
    private boolean pageFailed = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        root = new FrameLayout(this);
        root.setBackgroundColor(Color.rgb(7, 11, 26));
        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(7, 11, 26));
        root.addView(web, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);
        web.setFocusable(true);
        web.setFocusableInTouchMode(true);
        web.requestFocus();

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        s.setAllowFileAccess(false);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setUserAgentString(s.getUserAgentString() + " MahvarehAndroid/1");
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, true);

        web.addJavascriptInterface(new Bridge(), "MahvarehAndroid");

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                Uri u = req.getUrl();
                String scheme = u.getScheme() == null ? "" : u.getScheme();
                if ((scheme.equals("http") || scheme.equals("https")) && APP_HOST.equals(u.getHost())) return false;
                // Telegram, support chat, share targets, other sites: hand to the system.
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception e) { /* nothing can open it */ }
                return true;
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest req, WebResourceError err) {
                if (req.isForMainFrame()) {
                    pageFailed = true;
                    String html = "<html dir='rtl'><body style='background:#070b1a;color:#eef2ff;font-family:sans-serif;"
                            + "display:flex;flex-direction:column;align-items:center;justify-content:center;height:90vh;text-align:center'>"
                            + "<p style='font-size:18px'>اتصال برقرار نشد</p>"
                            + "<p style='color:#9aa6c7'>اینترنت یا فیلترشکن رو چک کن و دوباره امتحان کن.</p>"
                            + "<button onclick='location.replace(\"" + APP_URL + "\")' style='margin-top:16px;padding:12px 28px;border-radius:999px;"
                            + "border:1px solid #a78bfa;background:rgba(167,139,250,.18);color:#fff;font-size:16px'>تلاش دوباره</button>"
                            + "</body></html>";
                    view.loadDataWithBaseURL(APP_URL, html, "text/html", "utf-8", APP_URL);
                }
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onShowCustomView(View view, CustomViewCallback callback) {
                if (customView != null) { callback.onCustomViewHidden(); return; }
                customView = view;
                customCallback = callback;
                root.addView(view, new FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
                web.setVisibility(View.GONE);
                // D-pad fix (v1.2): the full-screen view must take focus,
                // otherwise WebView is GONE, nothing is focused, and the
                // remote's arrows/OK never reach the page — the player
                // controls (play/pause, exit full screen) were unreachable.
                view.setFocusable(true);
                view.setFocusableInTouchMode(true);
                view.requestFocus();
                setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
                hideSystemBars(true);
            }

            @Override
            public void onHideCustomView() {
                exitCustomView();
            }

            // No grey "play" poster over the video: the WebView's default
            // poster draws a play icon that the remote can never focus or
            // press (Mi Box report). A 1x1 transparent bitmap hides it.
            @Override
            public Bitmap getDefaultVideoPoster() {
                Bitmap b = Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888);
                b.eraseColor(Color.TRANSPARENT);
                return b;
            }
        });

        web.setDownloadListener((url, userAgent, contentDisposition, mimetype, contentLength) -> {
            if (url == null || url.startsWith("blob:") || url.startsWith("data:")) return; // handled by the bridge
            try {
                DownloadManager.Request r = new DownloadManager.Request(Uri.parse(url));
                r.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                r.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS,
                        android.webkit.URLUtil.guessFileName(url, contentDisposition, mimetype));
                ((DownloadManager) getSystemService(DOWNLOAD_SERVICE)).enqueue(r);
            } catch (Exception e) { /* ignore */ }
        });

        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= 23 && Build.VERSION.SDK_INT < 29
                && checkSelfPermission(android.Manifest.permission.WRITE_EXTERNAL_STORAGE) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{android.Manifest.permission.WRITE_EXTERNAL_STORAGE}, 1);
        }

        if (savedInstanceState != null) web.restoreState(savedInstanceState);
        else web.loadUrl(APP_URL);
    }

    private void exitCustomView() {
        if (customView == null) return;
        root.removeView(customView);
        customView = null;
        web.setVisibility(View.VISIBLE);
        web.requestFocus(); // give the D-pad back to the page
        if (customCallback != null) { try { customCallback.onCustomViewHidden(); } catch (Exception e) { /* ignore */ } }
        customCallback = null;
        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
        hideSystemBars(false);
    }

    @SuppressWarnings("deprecation")
    private void hideSystemBars(boolean hide) {
        View d = getWindow().getDecorView();
        if (hide) {
            d.setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
        } else {
            d.setSystemUiVisibility(View.SYSTEM_UI_FLAG_VISIBLE);
        }
    }

    /**
     * Remote keys always reach the page: if focus was lost (after full
     * screen, a dialog, a toast, returning from another app), hand it
     * back to the full-screen view or the WebView before dispatching.
     * DPAD_CENTER / ENTER / arrows / media keys are then delivered by
     * the WebView as DOM keydown (OK = Enter, keyCode 13).
     */
    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        int kc = event.getKeyCode();
        if (kc != KeyEvent.KEYCODE_BACK) {
            View target = customView != null ? customView : web;
            if (target != null && target.getVisibility() == View.VISIBLE && !target.hasFocus()) {
                target.requestFocus();
            }
        }
        return super.dispatchKeyEvent(event);
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (customView != null) customView.requestFocus();
        else if (web != null) web.requestFocus();
    }

    @Override
    public void onBackPressed() {
        if (customView != null) { exitCustomView(); return; }
        if (web.canGoBack() && !pageFailed) { web.goBack(); return; }
        super.onBackPressed();
    }

    @Override
    protected void onUserLeaveHint() {
        // Home button while a video is playing full screen -> picture-in-picture.
        if (customView != null && Build.VERSION.SDK_INT >= 26) {
            try {
                enterPictureInPictureMode(new PictureInPictureParams.Builder()
                        .setAspectRatio(new Rational(16, 9)).build());
            } catch (Exception e) { /* PiP not allowed */ }
        }
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @Override
    protected void onDestroy() {
        if (web != null) { web.destroy(); }
        super.onDestroy();
    }

    /** Receives recordings from the web app in base64 pieces and writes them to the gallery. */
    class Bridge {
        private final Map<String, Target> files = new HashMap<>();
        private int nextId = 1;

        class Target {
            Uri uri; File file; OutputStream out; String name; String mime;
        }

        @JavascriptInterface
        public String version() { return "1"; }

        @JavascriptInterface
        public synchronized String begin(String name, String mime) {
            try {
                String safe = name.replaceAll("[\\\\/:*?\"<>|]", "_");
                Target t = new Target();
                t.name = safe;
                t.mime = mime == null || mime.isEmpty() ? "video/mp4" : mime;
                if (Build.VERSION.SDK_INT >= 29) {
                    ContentValues v = new ContentValues();
                    v.put(MediaStore.MediaColumns.DISPLAY_NAME, safe);
                    v.put(MediaStore.MediaColumns.MIME_TYPE, t.mime);
                    v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_MOVIES + "/Mahvareh");
                    v.put(MediaStore.MediaColumns.IS_PENDING, 1);
                    ContentResolver cr = getContentResolver();
                    Uri coll = t.mime.startsWith("video/")
                            ? MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
                            : MediaStore.Downloads.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY);
                    t.uri = cr.insert(coll, v);
                    if (t.uri == null) return "";
                    t.out = cr.openOutputStream(t.uri);
                } else {
                    File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MOVIES), "Mahvareh");
                    if (!dir.exists() && !dir.mkdirs()) {
                        dir = new File(getExternalFilesDir(Environment.DIRECTORY_MOVIES), "Mahvareh");
                        dir.mkdirs();
                    }
                    t.file = new File(dir, safe);
                    t.out = new FileOutputStream(t.file);
                }
                String id = String.valueOf(nextId++);
                files.put(id, t);
                return id;
            } catch (Exception e) {
                return "";
            }
        }

        @JavascriptInterface
        public synchronized boolean append(String id, String base64) {
            Target t = files.get(id);
            if (t == null) return false;
            try {
                t.out.write(Base64.decode(base64, Base64.DEFAULT));
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public synchronized boolean finish(String id) {
            Target t = files.remove(id);
            if (t == null) return false;
            try {
                t.out.flush();
                t.out.close();
                if (t.uri != null && Build.VERSION.SDK_INT >= 29) {
                    ContentValues v = new ContentValues();
                    v.put(MediaStore.MediaColumns.IS_PENDING, 0);
                    getContentResolver().update(t.uri, v, null, null);
                } else if (t.file != null) {
                    MediaScannerConnection.scanFile(MainActivity.this,
                            new String[]{t.file.getAbsolutePath()}, new String[]{t.mime}, null);
                }
                final String n = t.name;
                runOnUiThread(() -> Toast.makeText(MainActivity.this,
                        "در گالری ذخیره شد: Movies/Mahvareh/" + n, Toast.LENGTH_LONG).show());
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public synchronized void abort(String id) {
            Target t = files.remove(id);
            if (t == null) return;
            try { t.out.close(); } catch (Exception e) { /* ignore */ }
            try {
                if (t.uri != null) getContentResolver().delete(t.uri, null, null);
                else if (t.file != null) t.file.delete();
            } catch (Exception e) { /* ignore */ }
        }
    }
}

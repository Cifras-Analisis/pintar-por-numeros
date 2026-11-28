/*
 * MainActivity.java — Android app for "Pintar por números / Paint by numbers".
 * Original code for this project (MIT License, see LICENSE).
 *
 * The app is a WebView showing the offline page bundled in the APK (assets/index.html, made by build.py).
 * The app has NO permissions at all, not even internet: the page cannot download or send anything.
 * Native code only adds what a WebView lacks:
 *   - choosing a photo or a project file (Android's file picker),
 *   - saving exports with Android's "Save" window (Storage Access Framework; the user picks the place),
 *   - printing with Android's print service (which also offers "Save as PDF").
 * Links to other websites open in the user's browser, never inside the app.
 */
package io.github.cifras_analisis.pintarpornumeros;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.ParcelFileDescriptor;
import android.print.PageRange;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.util.Base64;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayDeque;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

public class MainActivity extends Activity {
    private static final String PAGE = "file:///android_asset/index.html";
    private static final int REQ_OPEN = 1;
    private static final int REQ_SAVE = 2;
    private static final long MAX_FILE = 1024L * 1024 * 1024; // safety limit for one export (1 GB)

    private FrameLayout root;
    private WebView web;
    private ValueCallback<Uri[]> fileCallback;

    /** An export written by the page in pieces, waiting for the user to choose where to save it. */
    private static final class Pending {
        String id, name, mime;
        File file;
        long size;
    }
    private final Map<String, Pending> writing = new HashMap<>(); // used from the JavaScript bridge thread
    private final ArrayDeque<Pending> saveQueue = new ArrayDeque<>(); // UI thread only
    private Pending saving; // UI thread only
    private int nextId = 1;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        boolean night = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        root = new FrameLayout(this);
        root.setBackgroundColor(night ? 0xFF1F1B17 : 0xFFFFFDF9);
        setContentView(root);
        setUpSystemBars(night);
        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true);
        clearExports();
        createWebView();
    }

    private void createWebView() {
        web = new WebView(this);
        root.addView(web, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true); // the page remembers only its language and mode
        s.setAllowFileAccess(false); // the bundled page only (assets stay readable), no other files
        s.setAllowFileAccessFromFileURLs(false);
        s.setAllowUniversalAccessFromFileURLs(false);
        s.setGeolocationEnabled(false);
        s.setSupportMultipleWindows(false);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setMediaPlaybackRequiresUserGesture(true);
        // while Android's Save, Print or file windows are in front the app is in the background: keep the page's process
        // important so the system does not close it (and lose the design) to free memory
        if (Build.VERSION.SDK_INT >= 26) web.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false);
        web.addJavascriptInterface(new Bridge(), "PPNAndroid");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return openOutside(request.getUrl());
            }

            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                // the page ran out of memory (for example with a huge photo): start it again instead of closing the app
                root.removeView(web);
                web.destroy();
                createWebView();
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = callback;
                Intent i = new Intent(Intent.ACTION_GET_CONTENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType(onlyImages(params.getAcceptTypes()) ? "image/*" : "*/*");
                try {
                    startActivityForResult(i, REQ_OPEN);
                    return true;
                } catch (ActivityNotFoundException e) {
                    fileCallback = null;
                    return false;
                }
            }
        });
        web.loadUrl(PAGE);
    }

    /** Our own page stays in the app; web links open in the browser; anything else is blocked. */
    private boolean openOutside(Uri u) {
        String url = u.toString();
        if (url.startsWith("file:///android_asset/")) return false;
        String scheme = u.getScheme() == null ? "" : u.getScheme().toLowerCase(Locale.ROOT);
        if (scheme.equals("https") || scheme.equals("http") || scheme.equals("mailto")) {
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, u).addCategory(Intent.CATEGORY_BROWSABLE));
            } catch (ActivityNotFoundException e) {
                // no browser installed: nothing to do
            }
        }
        return true;
    }

    private static boolean onlyImages(String[] accept) {
        boolean any = false;
        if (accept != null) for (String a : accept) for (String t : a.split(",")) {
            t = t.trim().toLowerCase(Locale.ROOT);
            if (t.isEmpty()) continue;
            if (!t.startsWith("image/")) return false;
            any = true;
        }
        return any;
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == REQ_OPEN) {
            if (fileCallback != null) {
                fileCallback.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultCode, data));
                fileCallback = null;
            }
            return;
        }
        if (requestCode == REQ_SAVE) {
            finishSave(resultCode == RESULT_OK && data != null ? data.getData() : null, false);
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    // ------------------------------------------------------------------ bridge used by the page (src/js/util.js)
    private final class Bridge {
        @JavascriptInterface
        public String version() {
            try {
                return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
            } catch (Exception e) {
                return "";
            }
        }

        /** Starts an export; returns its id, or "" if it cannot be written. */
        @JavascriptInterface
        public String begin(String name, String mime) {
            Pending p = new Pending();
            p.name = safeName(name);
            p.mime = safeMime(mime);
            try {
                File dir = new File(getCacheDir(), "exports");
                if (!dir.isDirectory() && !dir.mkdirs()) return "";
                p.file = File.createTempFile("export", ".tmp", dir);
            } catch (IOException e) {
                return "";
            }
            synchronized (writing) {
                p.id = "f" + (nextId++);
                writing.put(p.id, p);
            }
            return p.id;
        }

        /** Appends one base64 piece of the export. */
        @JavascriptInterface
        public boolean chunk(String id, String base64) {
            Pending p;
            synchronized (writing) {
                p = writing.get(id);
            }
            if (p == null || base64 == null) return false;
            try {
                byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
                if (p.size + bytes.length > MAX_FILE) return false;
                try (FileOutputStream out = new FileOutputStream(p.file, true)) {
                    out.write(bytes);
                }
                p.size += bytes.length;
                return true;
            } catch (IllegalArgumentException | IOException e) {
                return false;
            }
        }

        /** The export is complete: ask the user where to save it. */
        @JavascriptInterface
        public void finish(String id) {
            final Pending p;
            synchronized (writing) {
                p = writing.remove(id);
            }
            if (p == null) return;
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    saveQueue.add(p);
                    nextSave();
                }
            });
        }

        /** Prints the page (its print layout) with Android's print service. Sizes in mm preselect the paper. */
        @JavascriptInterface
        public void print(final String title, final double widthMm, final double heightMm) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    printPage(title, widthMm, heightMm);
                }
            });
        }
    }

    private static String safeName(String n) {
        if (n == null) n = "";
        n = n.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_").trim();
        if (n.length() > 120) n = n.substring(n.length() - 120); // keep the extension
        return n.isEmpty() ? "export" : n;
    }

    private static String safeMime(String m) {
        if (m == null) return "application/octet-stream";
        m = m.split(";")[0].trim().toLowerCase(Locale.ROOT);
        return m.matches("[a-z0-9.+-]+/[a-z0-9.+-]+") ? m : "application/octet-stream";
    }

    // ------------------------------------------------------------------ saving with Android's "Save" window
    private void nextSave() {
        if (saving != null || saveQueue.isEmpty()) return;
        saving = saveQueue.poll();
        Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType(saving.mime);
        i.putExtra(Intent.EXTRA_TITLE, saving.name);
        try {
            startActivityForResult(i, REQ_SAVE);
        } catch (ActivityNotFoundException e) {
            finishSave(null, true);
        }
    }

    private void finishSave(final Uri target, boolean failed) {
        final Pending p = saving;
        saving = null;
        if (p == null) return;
        if (target == null) {
            deleteQuietly(p.file);
            report(p.name, false, failed);
            nextSave();
            return;
        }
        new Thread(new Runnable() {
            @Override
            public void run() {
                boolean ok = false;
                try (InputStream in = new FileInputStream(p.file); OutputStream out = getContentResolver().openOutputStream(target, "w")) {
                    if (out != null) {
                        byte[] buf = new byte[1 << 16];
                        int n;
                        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                        ok = true;
                    }
                } catch (IOException | SecurityException e) {
                    ok = false;
                }
                deleteQuietly(p.file);
                final boolean done = ok;
                runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        report(p.name, done, !done);
                        nextSave();
                    }
                });
            }
        }).start();
    }

    /** Tells the page how the save ended (it shows a message). */
    private void report(String name, boolean ok, boolean error) {
        try {
            JSONObject d = new JSONObject();
            d.put("ok", ok);
            d.put("error", error);
            d.put("name", name);
            web.evaluateJavascript("window.dispatchEvent(new CustomEvent('ppn-android-saved',{detail:" + d + "}))", null);
        } catch (Exception e) {
            // the page is gone: nothing to report
        }
    }

    private static void deleteQuietly(File f) {
        if (f != null && f.exists() && !f.delete()) f.deleteOnExit();
    }

    private void clearExports() {
        File[] old = new File(getCacheDir(), "exports").listFiles();
        if (old != null) for (File f : old) deleteQuietly(f);
    }

    // ------------------------------------------------------------------ printing
    private void printPage(String title, double widthMm, double heightMm) {
        PrintManager pm = (PrintManager) getSystemService(PRINT_SERVICE);
        if (pm == null) {
            afterPrint();
            return;
        }
        String name = title == null || title.trim().isEmpty() ? getString(R.string.app_name) : title.trim();
        final PrintDocumentAdapter inner = web.createPrintDocumentAdapter(name);
        PrintDocumentAdapter adapter = new PrintDocumentAdapter() {
            @Override
            public void onStart() {
                inner.onStart();
            }

            @Override
            public void onLayout(PrintAttributes oldAttributes, PrintAttributes newAttributes, CancellationSignal cancel, LayoutResultCallback callback, Bundle extras) {
                inner.onLayout(oldAttributes, newAttributes, cancel, callback, extras);
            }

            @Override
            public void onWrite(PageRange[] pages, ParcelFileDescriptor destination, CancellationSignal cancel, WriteResultCallback callback) {
                inner.onWrite(pages, destination, cancel, callback);
            }

            @Override
            public void onFinish() {
                inner.onFinish();
                afterPrint(); // the page leaves its print layout
            }
        };
        PrintAttributes.MediaSize media = mediaFor(widthMm, heightMm);
        PrintAttributes attrs = media == null ? null : new PrintAttributes.Builder().setMediaSize(media).build();
        try {
            pm.print(name, adapter, attrs);
        } catch (RuntimeException e) {
            afterPrint();
        }
    }

    private void afterPrint() {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (web != null) web.evaluateJavascript("window.dispatchEvent(new Event('ppn-android-printed'))", null);
            }
        });
    }

    /** A standard paper size matching the page (within 2 mm), in its orientation; null if none matches. */
    private static PrintAttributes.MediaSize mediaFor(double w, double h) {
        if (!(w > 0 && h > 0)) return null;
        PrintAttributes.MediaSize[] known = {
            PrintAttributes.MediaSize.ISO_A5, PrintAttributes.MediaSize.ISO_A4, PrintAttributes.MediaSize.ISO_A3,
            PrintAttributes.MediaSize.ISO_A2, PrintAttributes.MediaSize.ISO_A1, PrintAttributes.MediaSize.ISO_A0,
            PrintAttributes.MediaSize.NA_LETTER, PrintAttributes.MediaSize.NA_LEGAL, PrintAttributes.MediaSize.NA_TABLOID,
        };
        for (PrintAttributes.MediaSize m : known) {
            double mw = m.getWidthMils() * 0.0254, mh = m.getHeightMils() * 0.0254;
            if (Math.abs(mw - w) < 2 && Math.abs(mh - h) < 2) return m.asPortrait();
            if (Math.abs(mw - h) < 2 && Math.abs(mh - w) < 2) return m.asLandscape();
        }
        return null;
    }

    // ------------------------------------------------------------------ window
    private void setUpSystemBars(boolean night) {
        Window w = getWindow();
        int bar = night ? 0xFF1F1B17 : 0xFFFFFDF9;
        if (Build.VERSION.SDK_INT >= 30) {
            // edge to edge (required from Android 15): pad the page by the system bars, notch and keyboard
            w.setDecorFitsSystemWindows(false);
            w.setStatusBarColor(Color.TRANSPARENT);
            w.setNavigationBarColor(Color.TRANSPARENT);
            WindowInsetsController c = w.getInsetsController();
            if (c != null) {
                int light = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                c.setSystemBarsAppearance(night ? 0 : light, light);
            }
            root.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
                @Override
                public WindowInsets onApplyWindowInsets(View v, WindowInsets in) {
                    Insets i = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                    v.setPadding(i.left, i.top, i.right, i.bottom);
                    return WindowInsets.CONSUMED;
                }
            });
        } else {
            w.setStatusBarColor(bar);
            w.setNavigationBarColor(bar);
            if (!night) {
                int flags = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                if (Build.VERSION.SDK_INT >= 26) flags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
                root.setSystemUiVisibility(flags);
            }
        }
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        // keep the work: the back button sends the app to the background instead of closing it
        if (web != null && web.canGoBack()) web.goBack();
        else moveTaskToBack(true);
    }

    @Override
    protected void onDestroy() {
        if (fileCallback != null) {
            fileCallback.onReceiveValue(null);
            fileCallback = null;
        }
        if (web != null) {
            root.removeView(web);
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }
}

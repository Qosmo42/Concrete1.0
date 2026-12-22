package io.github.marioney.emipiano;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.media.midi.MidiDevice;
import android.media.midi.MidiDeviceInfo;
import android.media.midi.MidiManager;
import android.media.midi.MidiOutputPort;
import android.media.midi.MidiReceiver;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONArray;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * "Toca la tecla" as an Android app.
 *
 * The web app is bundled in assets/www and served from https://appassets.androidplatform.net/
 * (a secure origin, so the microphone works), fully offline.
 * Android's WebView has no Web MIDI, so USB MIDI is read here with android.media.midi and
 * passed to the page as window.__nativeMidi(status, data1, data2).
 */
public class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String START = "https://" + HOST + "/index.html";
    private static final int REQ_MIC = 1;

    private final Handler ui = new Handler(Looper.getMainLooper());
    private WebView web;
    private PermissionRequest pendingMic;
    private boolean playMode = false; // a song is open: landscape, full screen

    private MidiManager midi;
    private MidiManager.DeviceCallback midiCallback; // registered once the page is ready
    private final Map<Integer, MidiDevice> devices = new HashMap<>();
    private final Map<Integer, String> names = new HashMap<>();

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        web = new WebView(this);
        web.setBackgroundColor(0xFF16141A);
        setContentView(web);
        applyMode();

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        web.addJavascriptInterface(new Bridge(), "EmiNative");

        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                Uri u = req.getUrl();
                if (!HOST.equals(u.getHost())) return null;
                String path = u.getPath();
                if (path == null || path.isEmpty() || path.endsWith("/")) path = (path == null ? "/" : path) + "index.html";
                try {
                    InputStream in = getAssets().open("www" + path);
                    return new WebResourceResponse(mime(path), "utf-8", in);
                } catch (IOException e) {
                    return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found",
                            new HashMap<String, String>(), new ByteArrayInputStream(new byte[0]));
                }
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                return !HOST.equals(req.getUrl().getHost()); // never leave the app
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(final PermissionRequest req) {
                ui.post(() -> {
                    if (!Arrays.asList(req.getResources()).contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) {
                        req.deny();
                    } else if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                        req.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
                    } else {
                        if (pendingMic != null) pendingMic.deny(); // never leave a request unanswered
                        pendingMic = req;
                        requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQ_MIC);
                    }
                });
            }
        });

        if (getPackageManager().hasSystemFeature(PackageManager.FEATURE_MIDI)) {
            midi = (MidiManager) getSystemService(MIDI_SERVICE);
        }
        web.loadUrl(START);
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] perms, int[] results) {
        if (code != REQ_MIC || pendingMic == null) return;
        if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) {
            pendingMic.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
        } else {
            pendingMic.deny();
        }
        pendingMic = null;
    }

    // ------------------------------------------------------------------ USB MIDI

    /** Called by the page (via EmiNative.midiReady) once it can receive notes. */
    private void startMidi() {
        if (midi == null) { sendState(); return; }
        if (midiCallback == null) {
            midiCallback = new MidiManager.DeviceCallback() {
                @Override public void onDeviceAdded(MidiDeviceInfo info) { open(info); }
                @Override public void onDeviceRemoved(MidiDeviceInfo info) { close(info.getId()); sendState(); }
            };
            midi.registerDeviceCallback(midiCallback, ui);
        }
        for (MidiDeviceInfo info : midi.getDevices()) open(info);
        sendState();
    }

    private void open(final MidiDeviceInfo info) {
        final int id = info.getId();
        if (devices.containsKey(id) || info.getOutputPortCount() == 0) return;
        devices.put(id, null); // opening
        Bundle p = info.getProperties();
        String n = p.getString(MidiDeviceInfo.PROPERTY_NAME);
        if (n == null) n = p.getString(MidiDeviceInfo.PROPERTY_PRODUCT);
        final String name = n == null ? "MIDI" : n;
        midi.openDevice(info, device -> {
            if (device == null) { devices.remove(id); return; }
            devices.put(id, device);
            names.put(id, name);
            for (MidiDeviceInfo.PortInfo port : info.getPorts()) {
                if (port.getType() != MidiDeviceInfo.PortInfo.TYPE_OUTPUT) continue; // device -> us
                MidiOutputPort out = device.openOutputPort(port.getPortNumber());
                if (out != null) out.connect(new NoteParser());
            }
            sendState();
        }, ui);
    }

    private void close(int id) {
        MidiDevice d = devices.remove(id);
        names.remove(id);
        if (d != null) try { d.close(); } catch (IOException ignored) { }
    }

    private void sendState() {
        String arg;
        if (midi == null) {
            arg = "null";
        } else {
            List<String> list = new ArrayList<>(names.values());
            arg = new JSONArray(list).toString();
        }
        js("window.__nativeMidiState&&window.__nativeMidiState(" + arg + ")");
    }

    /** Pulls note-on / note-off out of the raw MIDI byte stream (handles running status). */
    private class NoteParser extends MidiReceiver {
        private int status = 0;
        private int data1 = -1;

        @Override
        public void onSend(byte[] msg, int offset, int count, long timestamp) {
            for (int i = offset; i < offset + count; i++) {
                int b = msg[i] & 0xFF;
                if (b >= 0xF8) continue;                 // real-time: clock, active sensing...
                if (b >= 0x80) { status = b < 0xF0 ? b : 0; data1 = -1; continue; }
                int cmd = status & 0xF0;
                if (cmd != 0x80 && cmd != 0x90) continue; // only notes matter
                if (data1 < 0) { data1 = b; continue; }
                final String call = "window.__nativeMidi&&window.__nativeMidi(" + status + "," + data1 + "," + b + ")";
                data1 = -1;
                ui.post(() -> js(call));
            }
        }
    }

    private class Bridge {
        @JavascriptInterface
        public void midiReady() { ui.post(MainActivity.this::startMidi); }

        /** Song open: landscape and full screen. Song list: the phone's own orientation, with bars. */
        @JavascriptInterface
        public void setPlayMode(final boolean on) {
            ui.post(() -> { playMode = on; applyMode(); });
        }

        /** Opens Android's share menu (mail, Drive, WhatsApp...) with a text report. */
        @JavascriptInterface
        public void share(final String title, final String text) {
            ui.post(() -> {
                Intent send = new Intent(Intent.ACTION_SEND);
                send.setType("text/plain");
                send.putExtra(Intent.EXTRA_SUBJECT, title);
                send.putExtra(Intent.EXTRA_TEXT, text);
                try { startActivity(Intent.createChooser(send, title)); } catch (Exception ignored) { }
            });
        }
    }

    // ------------------------------------------------------------------ plumbing

    private void js(String code) {
        if (web != null) web.evaluateJavascript(code, null);
    }

    private static String mime(String path) {
        if (path.endsWith(".html")) return "text/html";
        if (path.endsWith(".js")) return "text/javascript";
        if (path.endsWith(".css")) return "text/css";
        if (path.endsWith(".json")) return "application/json";
        if (path.endsWith(".webmanifest")) return "application/manifest+json";
        if (path.endsWith(".png")) return "image/png";
        if (path.endsWith(".svg")) return "image/svg+xml";
        return "application/octet-stream";
    }

    private void applyMode() {
        setRequestedOrientation(playMode ? ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
                : ActivityInfo.SCREEN_ORIENTATION_FULL_USER);
        systemBars(!playMode);
    }

    @SuppressWarnings("deprecation")
    private void systemBars(boolean show) {
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(show);
            WindowInsetsController c = getWindow().getInsetsController();
            if (c == null) return;
            if (show) {
                c.show(WindowInsets.Type.systemBars());
            } else {
                c.hide(WindowInsets.Type.systemBars());
                c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            }
        } else {
            getWindow().getDecorView().setSystemUiVisibility(show ? View.SYSTEM_UI_FLAG_VISIBLE
                    : View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                    | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) systemBars(!playMode);
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack(); // song -> song list
        else super.onBackPressed();
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (web != null) web.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
    }

    @Override
    protected void onDestroy() {
        if (midiCallback != null) midi.unregisterDeviceCallback(midiCallback);
        for (Integer id : new ArrayList<>(devices.keySet())) close(id);
        if (web != null) { web.destroy(); web = null; }
        super.onDestroy();
    }
}

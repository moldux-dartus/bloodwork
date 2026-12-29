package io.bloodwork.app;

import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.HapticFeedbackConstants;
import android.view.View;
import android.view.WindowManager;

import org.bloodlang.ui.BloodView;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class MainActivity extends Activity {
    private static final String PREFS_NAME = "bloodwork_prefs";
    private static final String KEY_SERVER_URL = "bloodwork_server_url";
    private static final String KEY_OUTBOX = "bloodwork_outbox";
    private static final String KEY_CACHED_TODAY = "bloodwork_cached_today";
    private static final String KEY_SHOW_INFO = "bloodwork_show_info";
    private static final String KEY_THEME_PACK = "bloodwork_theme_pack";
    private static final String DEFAULT_SERVER_URL = "http://192.168.8.2:8083";

    private static final int EV_HTTP_RESP = 1001;
    private static final int EV_INIT_STATE = 1003;
    private static final long POLL_INTERVAL_MS = 32L;

    static {
        System.loadLibrary("bloodwork");
    }

    private static native String nativePollCmd();

    private SharedPreferences prefs;
    private BloodView bloodView;
    private final ExecutorService httpExecutor = Executors.newFixedThreadPool(4);
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private volatile String serverUrl;
    private boolean polling = false;

    private final Runnable pollTask = new Runnable() {
        @Override
        public void run() {
            if (!polling || bloodView == null) return;
            drainCommands();
            mainHandler.postDelayed(this, POLL_INTERVAL_MS);
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        serverUrl = prefs.getString(KEY_SERVER_URL, DEFAULT_SERVER_URL);

        bloodView = new BloodView(this);
        bloodView.setId(View.generateViewId());
        bloodView.setDarkStatusBarIcons(false);
        setContentView(bloodView);

        bloodView.post(() -> {
            if (bloodView == null) return;
            try {
                JSONObject init = new JSONObject();
                init.put("seed", "a" + System.currentTimeMillis());
                init.put("server_url", serverUrl != null ? serverUrl : DEFAULT_SERVER_URL);
                init.put("outbox_json", prefs.getString(KEY_OUTBOX, ""));
                init.put("cached_today_json", prefs.getString(KEY_CACHED_TODAY, ""));
                init.put("show_info", prefs.getString(KEY_SHOW_INFO, ""));
                init.put("theme_pack", prefs.getString(KEY_THEME_PACK, "crimson"));
                bloodView.postEvent(EV_INIT_STATE, init.toString().getBytes(StandardCharsets.UTF_8));
                bloodView.requestFrame();
            } catch (Exception ignored) {
            }
        });
    }

    @Override
    protected void onResume() {
        super.onResume();
        polling = true;
        mainHandler.post(pollTask);
    }

    @Override
    protected void onPause() {
        polling = false;
        mainHandler.removeCallbacks(pollTask);
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        polling = false;
        mainHandler.removeCallbacks(pollTask);
        httpExecutor.shutdownNow();
        super.onDestroy();
    }

    private void drainCommands() {
        for (int i = 0; i < 24; i++) {
            String raw = nativePollCmd();
            if (raw == null) break;
            try {
                JSONObject cmd = new JSONObject(raw);
                String kind = cmd.optString("kind", "");
                String target = cmd.optString("target", "");
                String method = cmd.optString("method", "GET");
                String body = cmd.optString("body", "");
                long reqId = cmd.optLong("req_id", 0L);
                if (("http_req".equals(kind) || "http_get".equals(kind)) && !target.isEmpty()) {
                    runHttpReq(reqId, method, resolveUrl(target), body);
                } else if ("save_storage".equals(kind) && !target.isEmpty()) {
                    prefs.edit().putString(target, body).apply();
                    if (KEY_SERVER_URL.equals(target)) {
                        serverUrl = body.trim();
                    }
                } else if ("open_url".equals(kind) && !target.isEmpty()) {
                    openUrl(resolveUrl(target));
                } else if ("keep_screen_on".equals(kind)) {
                    if ("1".equals(target)) {
                        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                    } else {
                        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                    }
                } else if ("haptic".equals(kind)) {
                    if (bloodView != null) {
                        bloodView.performHapticFeedback(HapticFeedbackConstants.CONFIRM);
                    }
                }
            } catch (Exception ignored) {
            }
        }
    }

    private String resolveUrl(String target) {
        if (target.startsWith("http://") || target.startsWith("https://")) {
            return target;
        }
        String base = serverUrl.endsWith("/") ? serverUrl.substring(0, serverUrl.length() - 1) : serverUrl;
        String path = target.startsWith("/") ? target : "/" + target;
        return base + path;
    }

    private void runHttpReq(long reqId, String method, String urlStr, String reqBody) {
        String verb = method != null && !method.isEmpty() ? method.toUpperCase() : "GET";
        httpExecutor.execute(() -> {
            boolean ok = false;
            int status = 0;
            byte[] body = new byte[0];
            HttpURLConnection conn = null;
            try {
                URL url = new URL(urlStr);
                conn = (HttpURLConnection) url.openConnection();
                conn.setRequestMethod(verb);
                conn.setConnectTimeout(8000);
                conn.setReadTimeout(12000);
                if (!"GET".equals(verb) && !"HEAD".equals(verb)) {
                    conn.setRequestProperty("Content-Type", "application/json");
                    if (reqBody != null && !reqBody.isEmpty()) {
                        conn.setDoOutput(true);
                        byte[] outBytes = reqBody.getBytes(StandardCharsets.UTF_8);
                        conn.setFixedLengthStreamingMode(outBytes.length);
                        OutputStream os = conn.getOutputStream();
                        os.write(outBytes);
                        os.flush();
                        os.close();
                    }
                }
                status = conn.getResponseCode();
                InputStream in = status >= 200 && status < 400 ? conn.getInputStream() : conn.getErrorStream();
                if (in != null) {
                    ByteArrayOutputStream buf = new ByteArrayOutputStream();
                    byte[] tmp = new byte[4096];
                    int n;
                    while ((n = in.read(tmp)) != -1) {
                        buf.write(tmp, 0, n);
                    }
                    in.close();
                    body = buf.toByteArray();
                }
                ok = true;
            } catch (Exception ignored) {
                ok = false;
                status = 0;
                body = new byte[0];
            } finally {
                if (conn != null) conn.disconnect();
            }

            ByteBuffer packet = ByteBuffer.allocate(13 + body.length).order(ByteOrder.LITTLE_ENDIAN);
            packet.putLong(reqId);
            packet.put((byte) (ok ? 1 : 0));
            packet.putInt(status);
            packet.put(body);
            byte[] payload = packet.array();
            mainHandler.post(() -> {
                if (bloodView != null) {
                    bloodView.postEvent(EV_HTTP_RESP, payload);
                    bloodView.requestFrame();
                }
            });
        });
    }

    private void openUrl(String target) {
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(target));
            startActivity(intent);
        } catch (Exception ignored) {
        }
    }
}

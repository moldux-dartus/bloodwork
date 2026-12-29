package io.bloodwork.app;

import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;

import org.bloodlang.ui.BloodView;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class MainActivity extends Activity {
    private static final String PREFS_NAME = "bloodwork_prefs";
    private static final String KEY_SERVER_URL = "server_url";
    private static final String DEFAULT_SERVER_URL = "http://100.64.0.1:8083";

    private static final int EV_HTTP_RESP = 1001;
    private static final int EV_SET_SERVER_URL = 1002;
    private static final long POLL_INTERVAL_MS = 32L;

    static {
        System.loadLibrary("bloodwork");
    }

    private static native String nativePollCmd();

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

        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        serverUrl = prefs.getString(KEY_SERVER_URL, DEFAULT_SERVER_URL);

        bloodView = new BloodView(this);
        bloodView.setId(View.generateViewId());
        bloodView.setDarkStatusBarIcons(false);
        setContentView(bloodView);

        bloodView.post(() -> {
            if (bloodView != null && serverUrl != null && !serverUrl.isEmpty()) {
                bloodView.postEvent(EV_SET_SERVER_URL, serverUrl.getBytes(StandardCharsets.UTF_8));
                bloodView.requestFrame();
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
        for (int i = 0; i < 16; i++) {
            String raw = nativePollCmd();
            if (raw == null) break;
            try {
                JSONObject cmd = new JSONObject(raw);
                String kind = cmd.optString("kind", "");
                String target = cmd.optString("target", "");
                long reqId = cmd.optLong("req_id", 0L);
                if ("http_get".equals(kind) && !target.isEmpty()) {
                    runHttpGet(reqId, resolveUrl(target));
                } else if ("open_url".equals(kind) && !target.isEmpty()) {
                    openUrl(target);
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

    private void runHttpGet(long reqId, String urlStr) {
        httpExecutor.execute(() -> {
            boolean ok = false;
            int status = 0;
            byte[] body = new byte[0];
            HttpURLConnection conn = null;
            try {
                URL url = new URL(urlStr);
                conn = (HttpURLConnection) url.openConnection();
                conn.setRequestMethod("GET");
                conn.setConnectTimeout(8000);
                conn.setReadTimeout(12000);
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

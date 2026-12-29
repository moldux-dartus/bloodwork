package io.heem.app;

import android.Manifest;
import android.app.Activity;
import android.app.AlarmManager;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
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
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class MainActivity extends Activity {
    private static final String PREFS_NAME = "heem_prefs";
    private static final String KEY_SERVER_URL = "heem_server_url";
    private static final String KEY_OUTBOX = "heem_outbox";
    private static final String KEY_CACHED_TODAY = "heem_cached_today";
    private static final String KEY_SHOW_INFO = "heem_show_info";
    private static final String KEY_THEME_PACK = "heem_theme_pack";
    private static final String KEY_CACHED_BODYWEIGHT = "heem_cached_bodyweight";
    private static final String KEY_CACHED_FOOD_DAY = "heem_cached_food_day";
    private static final String KEY_CACHED_FOOD_14D = "heem_cached_food_14d";
    private static final String DEFAULT_SERVER_URL = "";

    private static final int EV_HTTP_RESP = 1001;
    private static final int EV_INIT_STATE = 1003;
    private static final int EV_ONLINE = 1004;
    private static final int REQ_NOTIF_PERM = 7101;
    private static final long POLL_INTERVAL_MS = 32L;

    public static volatile boolean isForeground = false;

    static {
        System.loadLibrary("heem");
    }

    private static native String nativePollCmd();

    private SharedPreferences prefs;
    private BloodView bloodView;
    private ConnectivityManager connMgr;
    private ConnectivityManager.NetworkCallback netCallback;
    private boolean notifPermRequested = false;
    private final ExecutorService httpExecutor = Executors.newFixedThreadPool(4);
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private volatile String serverUrl = "";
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
        if (serverUrl == null) serverUrl = "";

        bloodView = new BloodView(this);
        bloodView.setId(View.generateViewId());
        bloodView.setDarkStatusBarIcons(false);
        setContentView(bloodView);

        registerNetworkCallback();

        bloodView.post(() -> {
            if (bloodView == null) return;
            try {
                JSONObject init = new JSONObject();
                init.put("seed", "a" + System.currentTimeMillis());
                init.put("server_url", serverUrl.trim());
                init.put("outbox_json", prefs.getString(KEY_OUTBOX, ""));
                init.put("cached_today_json", prefs.getString(KEY_CACHED_TODAY, ""));
                init.put("show_info", prefs.getString(KEY_SHOW_INFO, ""));
                init.put("theme_pack", prefs.getString(KEY_THEME_PACK, "crimson"));
                init.put("is_native", true);
                init.put("cached_bodyweight_json", prefs.getString(KEY_CACHED_BODYWEIGHT, ""));
                init.put("today_date", new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date()));
                init.put("cached_food_day_json", prefs.getString(KEY_CACHED_FOOD_DAY, ""));
                init.put("cached_food_14d_json", prefs.getString(KEY_CACHED_FOOD_14D, ""));
                init.put("now_time", new SimpleDateFormat("HH:mm", Locale.US).format(new Date()));
                bloodView.postEvent(EV_INIT_STATE, init.toString().getBytes(StandardCharsets.UTF_8));
                bloodView.requestFrame();
            } catch (Exception ignored) {
            }
        });
    }

    private void registerNetworkCallback() {
        connMgr = getSystemService(ConnectivityManager.class);
        if (connMgr == null) return;
        netCallback = new ConnectivityManager.NetworkCallback() {
            @Override
            public void onAvailable(Network network) {
                mainHandler.post(() -> {
                    if (bloodView != null && serverUrl != null && !serverUrl.trim().isEmpty()) {
                        bloodView.postEvent(EV_ONLINE, new byte[0]);
                        bloodView.requestFrame();
                    }
                });
            }
        };
        try {
            NetworkRequest req = new NetworkRequest.Builder()
                    .addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                    .build();
            connMgr.registerNetworkCallback(req, netCallback);
        } catch (Exception ignored) {
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        isForeground = true;
        polling = true;
        mainHandler.post(pollTask);
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (nm != null) {
            nm.cancel(RestTimerReceiver.NOTIF_ID);
        }
    }

    @Override
    protected void onPause() {
        isForeground = false;
        polling = false;
        mainHandler.removeCallbacks(pollTask);
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        isForeground = false;
        polling = false;
        mainHandler.removeCallbacks(pollTask);
        if (connMgr != null && netCallback != null) {
            try {
                connMgr.unregisterNetworkCallback(netCallback);
            } catch (Exception ignored) {
            }
        }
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
                    String resolved = resolveUrl(target);
                    if (resolved.isEmpty()) {
                        deliverHttpError(reqId);
                    } else {
                        runHttpReq(reqId, method, resolved, body);
                    }
                } else if ("save_storage".equals(kind) && !target.isEmpty()) {
                    prefs.edit().putString(target, body).apply();
                    if (KEY_SERVER_URL.equals(target)) {
                        serverUrl = body.trim();
                    }
                } else if ("open_url".equals(kind) && !target.isEmpty()) {
                    String resolved = resolveUrl(target);
                    if (!resolved.isEmpty()) openUrl(resolved);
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
                } else if ("schedule_rest_notif".equals(kind)) {
                    long secs = 0L;
                    try { secs = Long.parseLong(target.trim()); } catch (Exception ignored) {}
                    if (secs > 0L) scheduleRestNotification(secs, body);
                } else if ("cancel_rest_notif".equals(kind)) {
                    cancelRestNotification();
                }
            } catch (Exception ignored) {
            }
        }
    }

    private void scheduleRestNotification(long secs, String label) {
        if (Build.VERSION.SDK_INT >= 33 && !notifPermRequested) {
            if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                notifPermRequested = true;
                requestPermissions(new String[] { Manifest.permission.POST_NOTIFICATIONS }, REQ_NOTIF_PERM);
            }
        }
        AlarmManager am = getSystemService(AlarmManager.class);
        if (am == null) return;
        Intent intent = new Intent(this, RestTimerReceiver.class);
        intent.putExtra(RestTimerReceiver.EXTRA_LABEL, label != null ? label : "");
        PendingIntent pi = PendingIntent.getBroadcast(
                this,
                RestTimerReceiver.NOTIF_ID,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        long triggerAt = SystemClock.elapsedRealtime() + secs * 1000L;
        am.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, triggerAt, pi);
    }

    private void cancelRestNotification() {
        AlarmManager am = getSystemService(AlarmManager.class);
        if (am != null) {
            Intent intent = new Intent(this, RestTimerReceiver.class);
            PendingIntent pi = PendingIntent.getBroadcast(
                    this,
                    RestTimerReceiver.NOTIF_ID,
                    intent,
                    PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE
            );
            if (pi != null) {
                am.cancel(pi);
                pi.cancel();
            }
        }
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (nm != null) {
            nm.cancel(RestTimerReceiver.NOTIF_ID);
        }
    }

    private String resolveUrl(String target) {
        if (target.startsWith("http://") || target.startsWith("https://")) {
            return target;
        }
        String trimmed = serverUrl != null ? serverUrl.trim() : "";
        if (trimmed.isEmpty()) return "";
        String base = trimmed.endsWith("/") ? trimmed.substring(0, trimmed.length() - 1) : trimmed;
        String path = target.startsWith("/") ? target : "/" + target;
        return base + path;
    }

    private void deliverHttpError(long reqId) {
        ByteBuffer packet = ByteBuffer.allocate(13).order(ByteOrder.LITTLE_ENDIAN);
        packet.putLong(reqId);
        packet.put((byte) 0);
        packet.putInt(0);
        byte[] payload = packet.array();
        mainHandler.post(() -> {
            if (bloodView != null) {
                bloodView.postEvent(EV_HTTP_RESP, payload);
                bloodView.requestFrame();
            }
        });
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

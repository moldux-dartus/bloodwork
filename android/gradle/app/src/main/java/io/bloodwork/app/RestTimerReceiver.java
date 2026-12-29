package io.bloodwork.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

public final class RestTimerReceiver extends BroadcastReceiver {
    public static final String CHANNEL_ID = "bloodwork_rest";
    public static final int NOTIF_ID = 4101;
    public static final String EXTRA_LABEL = "exercise_label";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (MainActivity.isForeground) {
            return;
        }
        String label = intent != null ? intent.getStringExtra(EXTRA_LABEL) : null;
        String text = (label != null && !label.isEmpty())
                ? "Next set ready — " + label
                : "Next set ready";

        NotificationManager nm = context.getSystemService(NotificationManager.class);
        if (nm == null) return;

        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel ch = new NotificationChannel(
                    CHANNEL_ID,
                    "Rest Timer",
                    NotificationManager.IMPORTANCE_HIGH
            );
            ch.enableVibration(true);
            ch.setDescription("Alerts when a workout rest timer finishes in the background.");
            nm.createNotificationChannel(ch);
        }

        Intent launch = new Intent(context, MainActivity.class);
        launch.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent contentPi = PendingIntent.getActivity(
                context,
                NOTIF_ID,
                launch,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Notification.Builder nb = Build.VERSION.SDK_INT >= 26
                ? new Notification.Builder(context, CHANNEL_ID)
                : new Notification.Builder(context);
        nb.setSmallIcon(R.mipmap.ic_launcher)
                .setContentTitle("Rest complete")
                .setContentText(text)
                .setContentIntent(contentPi)
                .setAutoCancel(true);

        try {
            nm.notify(NOTIF_ID, nb.build());
        } catch (SecurityException ignored) {
        }
    }
}

package fr.assomoutain.rando;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;

/**
 * 📞 Appel de groupe en cours (spec/buddies.md §5.7) : sans service « micro » au premier plan, Android coupe le micro
 * de l'appli dès que l'écran se verrouille ou qu'on passe à une autre appli (Android 11 et plus) ; les autres
 * n'entendent plus rien. Démarré par l'appli quand on entre dans un appel vocal, arrêté quand on en sort.
 */
public class MicroService extends Service {
    private static final String CHANNEL = "appel-en-cours";

    static void demarrer(Context ctx) {
        try {
            androidx.core.content.ContextCompat.startForegroundService(ctx, new Intent(ctx, MicroService.class));
        } catch (Exception ignored) { /* appli pas au premier plan : l'appel marche, écran allumé seulement */ }
    }

    static void arreter(Context ctx) { ctx.stopService(new Intent(ctx, MicroService.class)); }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        int type = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R ? ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE : 0;
        try {
            ServiceCompat.startForeground(this, 8, notification(), type);
        } catch (Exception e) { // micro refusé, ou démarré hors premier plan (Android 14)
            stopSelf();
        }
        return START_NOT_STICKY;
    }

    @Override
    public IBinder onBind(Intent intent) { return null; }

    private Notification notification() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "Appel en cours", NotificationManager.IMPORTANCE_LOW);
            ch.setShowBadge(false);
            getSystemService(NotificationManager.class).createNotificationChannel(ch);
        }
        Intent open = new Intent(this, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE);
        return new NotificationCompat.Builder(this, CHANNEL)
            .setContentTitle("Appel en cours")
            .setSmallIcon(android.R.drawable.stat_sys_phone_call)
            .setContentIntent(pi)
            .setOngoing(true)
            .setSilent(true)
            .setUsesChronometer(true)
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .build();
    }
}

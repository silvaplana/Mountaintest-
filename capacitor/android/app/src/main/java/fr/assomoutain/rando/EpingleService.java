package fr.assomoutain.rando;

import android.annotation.SuppressLint;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import androidx.annotation.NonNull;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;
import com.google.android.gms.location.FusedLocationProviderClient;
import com.google.android.gms.location.LocationCallback;
import com.google.android.gms.location.LocationRequest;
import com.google.android.gms.location.LocationResult;
import com.google.android.gms.location.LocationServices;
import com.google.android.gms.location.Priority;
import org.json.JSONObject;

/**
 * 📍 Position des buddies (spec/buddies.md §5.9) : tant que l'épingle est enfoncée, une position toutes les
 * cinq minutes environ, écran éteint compris (le GPS dort entre deux). S'arrête seul à l'heure prévue (ce soir).
 * Chaque position est gardée (la dernière seulement) et passée à l'appli (BuddiesPlugin), qui l'envoie aux buddies
 * à la synchro ; appli fermée, elle est relue au retour (derniere()).
 */
public class EpingleService extends Service {
    static final String PREFS = "epingle";
    private static final String CHANNEL = "position-muet"; // Seb, 26/11 : le plus discret possible ; l'ancien est effacé
    private static final long INTERVALLE_MS = 5 * 60_000L;
    /** Appelé à chaque position (BuddiesPlugin, appli ouverte ou en arrière-plan). */
    static volatile Ecouteur ecouteur;
    interface Ecouteur { void position(JSONObject p); }

    private FusedLocationProviderClient fused;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable fin = this::stopSelf;
    private final LocationCallback callback = new LocationCallback() {
        @Override
        public void onLocationResult(@NonNull LocationResult result) {
            Location l = result.getLastLocation();
            if (l == null) return;
            JSONObject o = new JSONObject();
            try {
                o.put("lat", l.getLatitude()).put("lon", l.getLongitude()).put("t", l.getTime());
                if (l.hasAltitude()) o.put("alt", l.getAltitude());
            } catch (Exception ignored) { return; }
            getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString("derniere", o.toString()).apply();
            envoyerDirect(l);
            Ecouteur e = ecouteur;
            if (e != null) e.position(o);
        }
    };

    static void demarrer(Context ctx, long jusqu, String jeton, String url) {
        androidx.core.content.ContextCompat.startForegroundService(ctx, new Intent(ctx, EpingleService.class)
            .putExtra("jusqu", jusqu).putExtra("jeton", jeton).putExtra("url", url));
    }

    /** Un seul envoi à la fois, hors du fil principal. */
    private final java.util.concurrent.ExecutorService envois = java.util.concurrent.Executors.newSingleThreadExecutor();

    /**
     * 📍 Envoi direct au serveur (Seb, 6/12 : sur le Samsung de Benoît, écran verrouillé, la WebView dort et la
     * position ne partait plus). Jeton propre au partage, valable jusqu'à la fin de l'épingle ; sans jeton (pas de
     * réseau au moment d'enfoncer l'épingle), seule l'appli envoie, comme avant. Raté : la position suivante part
     * 5 minutes plus tard, seule la plus récente compte.
     */
    private void envoyerDirect(Location l) {
        android.content.SharedPreferences sp = getSharedPreferences(PREFS, MODE_PRIVATE);
        String jeton = sp.getString("jeton", null), url = sp.getString("url", null);
        if (jeton == null || url == null) return;
        boolean roule = enVoiture(sp, l);
        envois.execute(() -> {
            java.net.HttpURLConnection c = null;
            try {
                JSONObject o = new JSONObject().put("lat", l.getLatitude()).put("lon", l.getLongitude()).put("t", l.getTime()).put("en_voiture", roule);
                if (l.hasAltitude()) o.put("alt", l.getAltitude());
                c = (java.net.HttpURLConnection) new java.net.URL(url + "/buddies/position-directe").openConnection();
                c.setConnectTimeout(20_000);
                c.setReadTimeout(20_000);
                c.setRequestMethod("POST");
                c.setDoOutput(true);
                c.setRequestProperty("Content-Type", "application/json");
                c.setRequestProperty("X-Jeton-Position", jeton);
                c.getOutputStream().write(o.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8));
                int code = c.getResponseCode();
                sp.edit().putString("dernier_envoi", System.currentTimeMillis() + " " + code).apply();
            } catch (Exception ex) {
                sp.edit().putString("dernier_envoi", System.currentTimeMillis() + " " + ex.getClass().getSimpleName()).apply();
            } finally {
                if (c != null) c.disconnect();
            }
        });
    }

    /** Même règle que capacitor/src/buddies/enVoiture.ts : les deux derniers trajets de 2 à 15 min, > 50 km/h. */
    static boolean enVoiture(android.content.SharedPreferences sp, Location l) {
        String[] avant = sp.getString("fixes", "").split(";");
        java.util.ArrayList<double[]> fixes = new java.util.ArrayList<>();
        for (String x : avant) {
            String[] v = x.split(",");
            if (v.length != 3) continue;
            double t = Double.parseDouble(v[2]);
            if (t < l.getTime() && l.getTime() - t < 30 * 60_000) fixes.add(new double[] { Double.parseDouble(v[0]), Double.parseDouble(v[1]), t });
        }
        fixes.add(new double[] { l.getLatitude(), l.getLongitude(), l.getTime() });
        while (fixes.size() > 3) fixes.remove(0);
        StringBuilder sb = new StringBuilder();
        for (double[] x : fixes) sb.append(x[0]).append(',').append(x[1]).append(',').append((long) x[2]).append(';');
        sp.edit().putString("fixes", sb.toString()).apply();
        if (fixes.size() < 3) return false;
        for (int i = 1; i < 3; i++) {
            double[] a = fixes.get(i - 1), b = fixes.get(i);
            double dt = b[2] - a[2];
            float[] d = new float[1];
            Location.distanceBetween(a[0], a[1], b[0], b[1], d);
            if (dt < 2 * 60_000 || dt > 15 * 60_000 || d[0] / (dt / 3_600_000) / 1000 < 50) return false;
        }
        return true;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        fused = LocationServices.getFusedLocationProviderClient(this);
    }

    @SuppressLint("MissingPermission") // demandée par l'appli avant d'enfoncer l'épingle
    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        long jusqu = intent != null ? intent.getLongExtra("jusqu", 0) : getSharedPreferences(PREFS, MODE_PRIVATE).getLong("jusqu", 0);
        long reste = jusqu - System.currentTimeMillis();
        android.content.SharedPreferences.Editor ed = getSharedPreferences(PREFS, MODE_PRIVATE).edit().putLong("jusqu", jusqu);
        // Relancé par Android (START_STICKY, intent nul) : on garde le jeton d'avant.
        if (intent != null) ed.putString("jeton", intent.getStringExtra("jeton")).putString("url", intent.getStringExtra("url"));
        ed.apply();
        ServiceCompat.startForeground(this, 7, notification(), ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);
        if (reste <= 0) { stopSelf(); return START_NOT_STICKY; }
        handler.removeCallbacks(fin);
        handler.postDelayed(fin, reste);
        fused.removeLocationUpdates(callback);
        LocationRequest r = new LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, INTERVALLE_MS)
            .setMinUpdateIntervalMillis(INTERVALLE_MS - 60_000L)
            .setMaxUpdateDelayMillis(0)
            .build();
        fused.requestLocationUpdates(r, callback, Looper.getMainLooper());
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        handler.removeCallbacks(fin);
        fused.removeLocationUpdates(callback);
        envois.shutdown();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) { return null; }

    private Notification notification() {
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            nm.deleteNotificationChannel("buddies-position");
            NotificationChannel ch = new NotificationChannel(CHANNEL, "Partage de position", NotificationManager.IMPORTANCE_MIN);
            ch.setShowBadge(false);
            nm.createNotificationChannel(ch);
        }
        long jusqu = getSharedPreferences(PREFS, MODE_PRIVATE).getLong("jusqu", 0);
        java.util.Calendar cal = java.util.Calendar.getInstance();
        cal.setTimeInMillis(jusqu);
        String heure = cal.get(java.util.Calendar.MINUTE) == 0 ? cal.get(java.util.Calendar.HOUR_OF_DAY) + " h"
            : String.format(java.util.Locale.FRANCE, "%d h %02d", cal.get(java.util.Calendar.HOUR_OF_DAY), cal.get(java.util.Calendar.MINUTE));
        Intent open = new Intent(this, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE);
        return new NotificationCompat.Builder(this, CHANNEL)
            .setContentTitle(jusqu > 0 ? "Partage de position actif jusqu'à " + heure : "Partage de position actif")
            .setSmallIcon(android.R.drawable.ic_menu_mylocation)
            .setContentIntent(pi)
            .setOngoing(true)
            .setPriority(NotificationCompat.PRIORITY_MIN)
            .setSilent(true)
            .setShowWhen(false)
            .build();
    }
}

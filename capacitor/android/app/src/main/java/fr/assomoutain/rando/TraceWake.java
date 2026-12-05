package fr.assomoutain.rando;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.BroadcastReceiver;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.view.WindowManager;
import androidx.annotation.NonNull;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;
import com.google.android.gms.location.FusedLocationProviderClient;
import com.google.android.gms.location.LocationCallback;
import com.google.android.gms.location.LocationRequest;
import com.google.android.gms.location.LocationResult;
import com.google.android.gms.location.LocationServices;
import com.google.android.gms.location.Priority;
import java.lang.ref.WeakReference;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;

/**
 * ⑂ Écran rallumé avant les carrefours (copie identique dans les deux prototypes, voir shared/).
 *
 * Pendant « ▶ Suivre la trace », ce service de premier plan garde le GPS actif écran éteint et :
 * - écran allumé : une position toutes les 2 s ; écran éteint : toutes les 5 s, et de nouveau toutes les 2 s
 *   à l'approche d'un carrefour (moins de 300 m, ou 30 s à la vitesse du moment) pour le prévenir à temps ;
 * - rallume l'écran à l'approche de chaque carrefour de la trace (25 m à pied, jusqu'à 150 m à vélo :
 *   environ 10 s avant d'y être, distance comptée le long de la trace comme le bandeau), le garde allumé jusqu'à ce qu'on l'ait passé, puis laisse Android
 *   l'éteindre à sa mise en veille habituelle ;
 * - rallume l'écran et vibre quand on quitte la trace (plus de 50 m).
 * L'appli s'affiche par-dessus l'écran de verrouillage pendant le suivi (comme une appli de navigation).
 * Les carrefours sont calculés par l'appli (chemins OpenStreetMap croisés avec la trace) et gardés hors ligne.
 */
public class TraceWake extends Service {
    private static final String CHANNEL = "trace-muet"; // sans chiffre sur l'icône (Seb, 26/11) ; l'ancien « trace » est effacé
    private static final double OFF_TRACK_M = 50;
    /** Distance d'alerte : environ 10 s avant le carrefour, entre 25 m (à pied) et 150 m ; l'écran reste éteint plus longtemps (Seb, 4/12). */
    private static final double LEAD_S = 10, MIN_LEAD_M = 25, MAX_LEAD_M = 150;
    /** Écran gardé allumé au plus 90 s pour un carrefour (si on s'arrête juste avant). */
    private static final long MAX_ON_MS = 90_000;
    /** Fréquence GPS : 2 s écran allumé ou près d'un carrefour, 5 s écran éteint sinon. */
    private static final long FAST_MS = 2_000, SLOW_MS = 5_000;
    private static final double NEAR_JUNCTION_M = 300, NEAR_JUNCTION_S = 30;
    /** Position trop imprécise (recalage du GPS) : elle ne rallume jamais l'écran (Seb, 4/12). */
    private static final float BAD_ACCURACY_M = 30;
    /** Hors trace seulement s'il dure : deux positions de suite, à au moins 8 s d'écart (un saut du GPS ne compte pas). */
    private static final long OFF_CONFIRM_MS = 8_000;

    /** Rallumages de l'écran et leur raison, lus par l'appli pour son journal (📓 Envoyer le journal). */
    private static final List<String> events = new ArrayList<>();
    private static synchronized void note(String s) {
        events.add(String.format(Locale.FRANCE, "%tT %s", System.currentTimeMillis(), s));
        if (events.size() > 200) events.remove(0);
    }
    public static synchronized List<String> takeEvents() { List<String> r = new ArrayList<>(events); events.clear(); return r; }

    private static volatile double[] line = new double[0];      // lon, lat, lon, lat…
    private static volatile double[] junctions = new double[0]; // idem
    /** Position de chaque carrefour le long de la trace (m depuis le départ), comme le bandeau « ⑂ carrefour dans … m ». */
    private static volatile double[] alongs = new double[0];
    private static volatile boolean active;
    /** Bouton ⑂ : rallumer l'écran (sinon le service garde seulement le GPS et la vibration hors trace). */
    private static volatile boolean wakeScreen = true;
    /** Bouton vibration hors trace. */
    private static volatile boolean vibrateOff = true;
    private static WeakReference<Activity> activityRef = new WeakReference<>(null);

    /** Trace en cours : l'appli passe devant l'écran de verrouillage au rallumage (par défaut, demande de Seb). */
    public static boolean isActive() { return active; }
    public static boolean isRunning() { return active; }

    /** Démarre le suivi (depuis l'activité visible) avec la trace et ses carrefours. */
    public static void start(Activity a, double[] lineLonLat, double[] junctionsLonLat, boolean wake, boolean vibrate) {
        wakeScreen = wake;
        vibrateOff = vibrate;
        double[] l = lineLonLat != null ? lineLonLat : new double[0], j = junctionsLonLat != null ? junctionsLonLat : new double[0];
        // Même trace relancée (réglage changé, appli revenue) : on garde les carrefours déjà annoncés.
        boolean same = Arrays.equals(l, line) && Arrays.equals(j, junctions);
        line = l;
        junctions = j;
        double[] al = new double[j.length / 2];
        for (int k = 0; k < al.length; k++) al[k] = locate(l, j[2 * k], j[2 * k + 1])[1];
        alongs = al;
        if (!same) fresh = true;
        note("suivi démarré : " + (j.length / 2) + " carrefours" + (same ? " (même trace)" : ""));
        active = true;
        activityRef = new WeakReference<>(a);
        showOverLock(a, true);
        Intent i = new Intent(a, TraceWake.class);
        if (Build.VERSION.SDK_INT >= 26) a.startForegroundService(i); else a.startService(i);
        if (instance != null && fresh) instance.reset();
    }
    private static volatile boolean fresh = true;

    public static void stop(Activity a) {
        active = false;
        a.stopService(new Intent(a, TraceWake.class));
        showOverLock(a, PocketMode.isEnabled(a));
    }

    @SuppressWarnings("deprecation")
    private static void showOverLock(Activity a, boolean on) {
        // Toujours devant le verrouillage (voir PocketMode.sync) ; rallumer l'écran seulement pendant la trace ou en mode poche.
        if (Build.VERSION.SDK_INT >= 27) { a.setShowWhenLocked(true); a.setTurnScreenOn(on); }
        else {
            a.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED);
            if (on) a.getWindow().addFlags(WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
            else a.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        }
    }

    private static TraceWake instance;
    private FusedLocationProviderClient fused;
    private PowerManager power;
    private PowerManager.WakeLock screenLock;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable release = this::releaseScreen;
    /** Carrefour en cours (-1 : aucun), et ceux à ne pas réannoncer tout de suite. */
    private int current = -1;
    // Statique : un arrêt puis une relance du service sur la même trace ne réannonce pas les carrefours passés.
    private static boolean[] done = new boolean[0];
    private boolean wasOff;
    /** Heure de la première position hors trace de suite (0 : sur la trace). */
    private long offSince;
    private boolean badFix;
    private Location prev;
    private long intervalMs;
    private boolean nearJunction;

    private final BroadcastReceiver screen = new BroadcastReceiver() {
        @Override public void onReceive(Context c, Intent i) { requestUpdates(); }
    };

    private final LocationCallback callback = new LocationCallback() {
        @Override public void onLocationResult(@NonNull LocationResult r) { for (Location l : r.getLocations()) onFix(l); }
    };

    @Override public IBinder onBind(Intent i) { return null; }

    @Override
    public void onCreate() {
        super.onCreate();
        instance = this;
        fused = LocationServices.getFusedLocationProviderClient(this);
        power = (PowerManager) getSystemService(Context.POWER_SERVICE);
        IntentFilter f = new IntentFilter(Intent.ACTION_SCREEN_ON);
        f.addAction(Intent.ACTION_SCREEN_OFF);
        registerReceiver(screen, f);
    }

    @SuppressLint("MissingPermission") // la position est déjà autorisée : le suivi l'utilise
    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        ServiceCompat.startForeground(this, 7, notification(), Build.VERSION.SDK_INT >= 29 ? ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION : 0);
        if (fresh) reset();
        intervalMs = 0;
        requestUpdates();
        return START_NOT_STICKY;
    }

    /** (Re)demande le GPS à la fréquence voulue, seulement si elle change. */
    @SuppressLint("MissingPermission")
    private void requestUpdates() {
        long want = power.isInteractive() || nearJunction ? FAST_MS : SLOW_MS;
        if (want == intervalMs) return;
        intervalMs = want;
        fused.removeLocationUpdates(callback);
        try {
            fused.requestLocationUpdates(new LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, want)
                .setMinUpdateIntervalMillis(want / 2).setMaxUpdateDelayMillis(0).build(), callback, Looper.getMainLooper());
        } catch (SecurityException e) { stopSelf(); }
    }

    private void reset() {
        fresh = false;
        done = new boolean[junctions.length / 2];
        current = -1; wasOff = false; prev = null; offSince = 0;
    }

    private static double dist(double lon1, double lat1, double lon2, double lat2) {
        double k = Math.cos(Math.toRadians((lat1 + lat2) / 2));
        return Math.hypot((lon2 - lon1) * k, lat2 - lat1) * 111_320;
    }

    /**
     * Position sur la trace : { distance à la trace, distance depuis le départ le long de la trace } (m), même calcul que
     * locateOnLine côté appli (navigation.ts), donc le même chiffre que le bandeau « ⑂ carrefour dans … m » (Seb, 4/12).
     */
    private static double[] locate(double[] l, double lon, double lat) {
        if (l.length < 4) return new double[]{0, 0};
        double k = Math.cos(Math.toRadians(lat)) * 111_320, m = 111_320, best = Double.MAX_VALUE, along = 0, acc = 0;
        for (int i = 2; i + 1 < l.length; i += 2) {
            double ax = (l[i - 2] - lon) * k, ay = (l[i - 1] - lat) * m, dx = (l[i] - lon) * k - ax, dy = (l[i + 1] - lat) * m - ay;
            double l2 = dx * dx + dy * dy, t = l2 > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0;
            double off = Math.hypot(ax + t * dx, ay + t * dy), seg = dist(l[i - 2], l[i - 1], l[i], l[i + 1]);
            if (off < best) { best = off; along = acc + t * seg; }
            acc += seg;
        }
        return new double[]{best, along};
    }

    /** Distance de la position à la trace (plan local). */
    private static double offTrack(double[] l, double lon, double lat) {
        if (l.length < 4) return 0;
        double k = Math.cos(Math.toRadians(lat)) * 111_320, m = 111_320, best = Double.MAX_VALUE;
        for (int i = 2; i + 1 < l.length; i += 2) {
            double ax = (l[i - 2] - lon) * k, ay = (l[i - 1] - lat) * m, dx = (l[i] - lon) * k - ax, dy = (l[i + 1] - lat) * m - ay;
            double l2 = dx * dx + dy * dy, t = l2 > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0;
            best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
        }
        return best;
    }

    private void onFix(Location loc) {
        double lon = loc.getLongitude(), lat = loc.getLatitude();
        // Recalage du GPS (position imprécise, souvent un saut) : on n'en tient pas compte pour rallumer l'écran.
        if (loc.hasAccuracy() && loc.getAccuracy() > BAD_ACCURACY_M) {
            if (!badFix) note(String.format(Locale.FRANCE, "positions imprécises ignorées (précision %.0f m)", loc.getAccuracy()));
            badFix = true;
            return;
        }
        badFix = false;
        double speed = loc.hasSpeed() ? loc.getSpeed()
            : prev != null ? prev.distanceTo(loc) / Math.max(1, (loc.getTime() - prev.getTime()) / 1000.0) : 1.2;
        prev = loc;
        double lead = Math.max(MIN_LEAD_M, Math.min(MAX_LEAD_M, speed * LEAD_S));

        // Hors trace : écran rallumé 20 s et double vibration, une fois par sortie, si ça dure (pas un saut du GPS).
        double ecart = offTrack(line, lon, lat);
        boolean loin = ecart > OFF_TRACK_M + (loc.hasAccuracy() ? loc.getAccuracy() / 2 : 0);
        if (!loin) offSince = 0; else if (offSince == 0) offSince = loc.getTime();
        boolean off = loin && loc.getTime() - offSince >= OFF_CONFIRM_MS;
        if (off && !wasOff) {
            note(String.format(Locale.FRANCE, "hors trace : %.0f m, précision %.0f m%s", ecart, loc.getAccuracy(), wakeScreen ? ", écran rallumé" : ""));
            if (wakeScreen) wake(20_000); if (vibrateOff) vibrate(new long[]{0, 200, 100, 200});
        }
        if (!loin) wasOff = false; else if (off) wasOff = true;

        // Carrefours comptés LE LONG DE LA TRACE, comme le bandeau (Seb, 4/12 : avant, la distance à vol d'oiseau
        // rallumait l'écran pour un carrefour voisin de la trace mais pas encore sur mon chemin).
        double[] al = alongs;
        if (done.length != al.length) done = new boolean[al.length];
        double along = locate(line, lon, lat)[1];
        // Carrefour en cours : passé 25 m après lui (le bandeau ne l'affiche plus), écran relâché 4 s plus tard.
        if (current >= 0 && current < al.length && along > al[current] + 25) {
            note(String.format(Locale.FRANCE, "carrefour %d passé", current + 1));
            current = -1; handler.removeCallbacks(release); handler.postDelayed(release, 4_000);
        }
        int next = -1;
        double ahead = Double.MAX_VALUE;
        for (int i = 0; i < al.length; i++) {
            double d = al[i] - along;
            if (done[i] && Math.abs(d) > lead + 100) done[i] = false; // réarmé une fois bien loin (boucle, demi-tour)
            if (d > -10 && d < ahead) { ahead = d; next = i; }
        }
        ahead = Math.max(0, ahead);
        if (next >= 0 && !done[next] && ahead <= lead && !off && wakeScreen) {
            done[next] = true;
            boolean wasOn = power.isInteractive();
            note(String.format(Locale.FRANCE, "carrefour %d dans %.0f m (vitesse %.1f m/s, précision %.0f m)%s", next + 1, ahead, speed, loc.getAccuracy(), wasOn ? ", écran déjà allumé" : ", écran rallumé"));
            current = next;
            wake(MAX_ON_MS);
            if (!wasOn) vibrate(new long[]{0, 120});
        }
        double nearest = next >= 0 ? ahead : Double.MAX_VALUE;
        // Écran éteint : GPS plus lent, sauf à l'approche d'un carrefour.
        nearJunction = nearest < Math.max(NEAR_JUNCTION_M, speed * NEAR_JUNCTION_S);
        requestUpdates();
    }

    /** Écran allumé (et gardé allumé) pendant au plus ms ; ensuite la mise en veille normale reprend. */
    @SuppressWarnings("deprecation")
    private void wake(long ms) {
        handler.removeCallbacks(release);
        if (screenLock == null) {
            screenLock = power.newWakeLock(PowerManager.SCREEN_BRIGHT_WAKE_LOCK | PowerManager.ACQUIRE_CAUSES_WAKEUP
                | PowerManager.ON_AFTER_RELEASE, "assomoutain:carrefour");
            screenLock.setReferenceCounted(false);
        }
        Activity a = activityRef.get();
        if (a != null) a.runOnUiThread(() -> showOverLock(a, true));
        screenLock.acquire(ms);
        handler.postDelayed(release, ms);
    }

    /** Double tap : on lâche l'écran gardé allumé pour un carrefour, avant de l'éteindre. */
    public static void releaseForLock() {
        TraceWake w = instance;
        if (w != null) { w.handler.removeCallbacks(w.release); w.releaseScreen(); }
        note("double tap : écran éteint");
    }

    private void releaseScreen() {
        if (screenLock != null && screenLock.isHeld()) screenLock.release();
    }

    @SuppressWarnings("deprecation")
    private void vibrate(long[] pattern) {
        try {
            Vibrator v = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
            if (v == null) return;
            if (Build.VERSION.SDK_INT >= 26) v.vibrate(VibrationEffect.createWaveform(pattern, -1));
            else v.vibrate(pattern, -1);
        } catch (Exception ignored) { }
    }

    private Notification notification() {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26) {
            nm.deleteNotificationChannel("trace");
            NotificationChannel ch = new NotificationChannel(CHANNEL, "Suivi de la trace", NotificationManager.IMPORTANCE_LOW);
            ch.setShowBadge(false);
            nm.createNotificationChannel(ch);
        }
        Intent open = getPackageManager().getLaunchIntentForPackage(getPackageName());
        PendingIntent pi = open == null ? null : PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        return new NotificationCompat.Builder(this, CHANNEL)
            .setContentTitle("Suivi de la trace")
            .setContentText(!wakeScreen ? "Le GPS continue écran éteint ; vibration si tu quittes la trace."
                : junctions.length > 0 ? "L'écran se rallume avant les carrefours et si tu quittes la trace."
                : "L'écran se rallume si tu quittes la trace.")
            .setSmallIcon(android.R.drawable.ic_menu_directions)
            .setContentIntent(pi)
            .setOngoing(true)
            .build();
    }

    @Override
    public void onDestroy() {
        fused.removeLocationUpdates(callback);
        try { unregisterReceiver(screen); } catch (Exception ignored) { }
        handler.removeCallbacksAndMessages(null);
        releaseScreen();
        if (instance == this) instance = null;
        super.onDestroy();
    }
}

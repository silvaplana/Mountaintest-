package fr.assomoutain.rando;

import android.app.ActivityManager;
import android.app.ApplicationExitInfo;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.PrintWriter;
import java.io.StringWriter;
import java.nio.charset.StandardCharsets;
import java.util.List;

/**
 * 💥 Rapports de plantage (Seb, 3/12). Deux sources, écrites dans files/crashs/ ; l'appli (crashs.ts) les envoie au
 * serveur à l'ouverture suivante, quand il y a du réseau, puis les efface.
 * 1. Plantage Java : l'attrapeur écrit le rapport juste avant la fermeture, puis laisse Android fermer l'appli.
 * 2. Au lancement (Android 11 et plus) : pourquoi la dernière session s'est arrêtée, selon Android lui-même
 *    (plantage natif, carte comprise ; appli bloquée ; tuée faute de mémoire alors qu'elle était à l'écran).
 */
final class Crashs {
    private Crashs() { }

    private static final String PREFS = "crashs";
    private static boolean installe;

    static void installer(Context c) {
        if (installe) return; // l'activité peut renaître dans le même processus
        installe = true;
        Context app = c.getApplicationContext();
        Thread.UncaughtExceptionHandler avant = Thread.getDefaultUncaughtExceptionHandler();
        Thread.setDefaultUncaughtExceptionHandler((t, e) -> {
            try {
                StringWriter sw = new StringWriter();
                e.printStackTrace(new PrintWriter(sw));
                Throwable racine = e;
                while (racine.getCause() != null && racine.getCause() != racine) racine = racine.getCause();
                ecrire(app, "java", racine.getClass().getSimpleName() + ": " + racine.getMessage(),
                    "Fil : " + t.getName() + "\n\n" + sw);
            } catch (Throwable ignored) { }
            if (avant != null) avant.uncaughtException(t, e);
        });
        try { sortiesPrecedentes(app); } catch (Throwable ignored) { }
    }

    private static void sortiesPrecedentes(Context c) {
        if (Build.VERSION.SDK_INT < 30) return;
        SharedPreferences sp = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        long vu = sp.getLong("vu", 0);
        ActivityManager am = (ActivityManager) c.getSystemService(Context.ACTIVITY_SERVICE);
        List<ApplicationExitInfo> l = am.getHistoricalProcessExitReasons(c.getPackageName(), 0, 10);
        long plusRecent = vu;
        for (ApplicationExitInfo x : l) {
            plusRecent = Math.max(plusRecent, x.getTimestamp());
            if (vu == 0 || x.getTimestamp() <= vu) continue; // première fois : on ne remonte pas l'historique
            String quoi;
            switch (x.getReason()) {
                case ApplicationExitInfo.REASON_CRASH_NATIVE: quoi = "Plantage natif"; break;
                case ApplicationExitInfo.REASON_ANR: quoi = "Appli bloquée (ne répond pas)"; break;
                case ApplicationExitInfo.REASON_LOW_MEMORY:
                    if (x.getImportance() != ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND) continue;
                    quoi = "Tuée faute de mémoire, à l'écran"; break;
                default: continue; // plantage Java : déjà écrit par l'attrapeur ; le reste est normal
            }
            StringBuilder d = new StringBuilder("Processus : ").append(x.getProcessName())
                .append("\nDescription : ").append(x.getDescription())
                .append("\nMémoire (PSS) : ").append(x.getPss() / 1024).append(" Mo");
            if (x.getReason() == ApplicationExitInfo.REASON_ANR) {
                try (InputStream in = x.getTraceInputStream()) {
                    if (in != null) {
                        byte[] b = new byte[100_000];
                        int n = 0, k;
                        while (n < b.length && (k = in.read(b, n, b.length - n)) > 0) n += k;
                        d.append("\n\n").append(new String(b, 0, n, StandardCharsets.UTF_8));
                    }
                } catch (Exception ignored) { }
            }
            ecrire(c, "sortie", quoi, d.toString(), x.getTimestamp());
        }
        sp.edit().putLong("vu", Math.max(plusRecent, 1)).apply();
    }

    private static void ecrire(Context c, String nature, String resume, String detail) {
        ecrire(c, nature, resume, detail, System.currentTimeMillis());
    }

    private static void ecrire(Context c, String nature, String resume, String detail, long quand) {
        File dossier = new File(c.getFilesDir(), "crashs");
        //noinspection ResultOfMethodCallIgnored
        dossier.mkdirs();
        String[] deja = dossier.list();
        if (deja != null && deja.length >= 20) return; // jamais envoyés : on n'encombre pas le téléphone
        String version = "?";
        try { version = c.getPackageManager().getPackageInfo(c.getPackageName(), 0).versionName; } catch (Exception ignored) { }
        String texte = "Résumé : " + resume
            + "\nQuand : " + new java.text.SimpleDateFormat("yyyy-MM-dd HH:mm:ss Z", java.util.Locale.FRANCE).format(new java.util.Date(quand))
            + "\nNature : " + nature
            + "\nTéléphone : " + Build.MANUFACTURER + " " + Build.MODEL + " · Android " + Build.VERSION.RELEASE + " (API " + Build.VERSION.SDK_INT + ")"
            + "\nAppli : " + version + "\n\n" + detail;
        try (FileOutputStream f = new FileOutputStream(new File(dossier, "crash-" + quand + "-" + nature + ".txt"))) {
            f.write(texte.getBytes(StandardCharsets.UTF_8));
        } catch (Exception ignored) { }
    }
}

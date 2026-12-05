package fr.assomoutain.rando;

import android.app.Activity;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.view.PixelCopy;
import android.view.View;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Capture de l'écran de l'appli, carte comprise (Seb, 3/12 : « Un souci » s'ouvre avec la capture).
 * PixelCopy (Android 8+) copie la fenêtre telle qu'affichée, WebGL compris ; avant, dessin de la vue (carte noire).
 * CaptureEcran.prendre() → { donnees } : le JPEG en base64.
 * Événement « captureSysteme » : capture d'écran faite avec les boutons du téléphone (Android 14+, Seb, 5/12).
 * Événement « deuxVolumes » : volume + et volume − pressés ensemble, appli à l'écran (Seb, 3/12 ; MainActivity).
 */
@CapacitorPlugin(name = "CaptureEcran")
public class CaptureEcranPlugin extends Plugin {
    private static CaptureEcranPlugin instance;

    @Override
    public void load() { instance = this; }

    /** Appelé par MainActivity quand les deux boutons de volume sont enfoncés en même temps. */
    static void deuxVolumes() {
        if (instance != null) instance.notifyListeners("deuxVolumes", new JSObject());
    }

    /** Appelé par MainActivity quand une capture d'écran est faite avec les boutons du téléphone (Android 14+). */
    static void captureSysteme() {
        if (instance != null) instance.notifyListeners("captureSysteme", new JSObject());
    }

    @PluginMethod
    public void prendre(PluginCall call) {
        Activity a = getActivity();
        a.runOnUiThread(() -> {
            View v = a.getWindow().getDecorView();
            int w = v.getWidth(), h = v.getHeight();
            if (w == 0 || h == 0) { call.reject("Écran vide"); return; }
            Bitmap b = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
            if (Build.VERSION.SDK_INT >= 26) {
                PixelCopy.request(a.getWindow(), b, (r) -> {
                    if (r == PixelCopy.SUCCESS) ecrire(call, b); else call.reject("Capture impossible (" + r + ")");
                }, new Handler(Looper.getMainLooper()));
            } else {
                v.draw(new Canvas(b));
                ecrire(call, b);
            }
        });
    }

    private void ecrire(PluginCall call, Bitmap b) {
        new Thread(() -> {
            try {
                // L'image part directement en base64 (Seb, 3/12 : relire le fichier par l'adresse locale de la WebView ne
                // revenait parfois jamais, et la fenêtre du souci ne s'ouvrait plus).
                java.io.ByteArrayOutputStream o = new java.io.ByteArrayOutputStream();
                b.compress(Bitmap.CompressFormat.JPEG, 80, o);
                JSObject r = new JSObject();
                r.put("donnees", android.util.Base64.encodeToString(o.toByteArray(), android.util.Base64.NO_WRAP));
                call.resolve(r);
            } catch (Exception e) {
                call.reject(String.valueOf(e.getMessage()));
            }
        }).start();
    }
}

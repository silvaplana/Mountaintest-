package fr.assomoutain.rando;

import android.Manifest;
import android.content.Intent;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/**
 * 📞 Appeler un buddy par le vrai téléphone, discrètement (Seb, 3/12) : l'appel part tout de suite (sans le
 * composeur), puis l'appli revient devant ; l'appel continue derrière (pastille verte en haut pour y revenir).
 * Sans la permission « passer des appels », on ouvre le composeur comme avant.
 */
@CapacitorPlugin(name = "VraiAppel", permissions = { @Permission(alias = "appel", strings = { Manifest.permission.CALL_PHONE }) })
public class VraiAppelPlugin extends Plugin {
    /** L'appli est-elle devant ? (pour ne la remettre devant que si l'écran d'appel l'a recouverte) */
    private boolean devant = true;

    @Override
    protected void handleOnResume() { devant = true; }

    @Override
    protected void handleOnPause() { devant = false; }

    @PluginMethod
    public void appeler(PluginCall call) {
        if (getPermissionState("appel") == PermissionState.GRANTED) lancer(call);
        else requestPermissionForAlias("appel", call, "permission");
    }

    @PermissionCallback
    private void permission(PluginCall call) {
        lancer(call);
    }

    private void lancer(PluginCall call) {
        String numero = call.getString("numero", "");
        Uri tel = Uri.parse("tel:" + Uri.encode(numero));
        if (getPermissionState("appel") != PermissionState.GRANTED) {
            getActivity().startActivity(new Intent(Intent.ACTION_DIAL, tel));
            call.resolve();
            return;
        }
        try {
            getActivity().startActivity(new Intent(Intent.ACTION_CALL, tel));
        } catch (Exception e) {
            getActivity().startActivity(new Intent(Intent.ACTION_DIAL, tel));
            call.resolve();
            return;
        }
        // L'écran d'appel s'ouvre plus ou moins vite selon le téléphone (Seb, 3/12 : 1 fois sur 3 il restait devant) :
        // on remet l'appli devant à 1,5 s, puis on revérifie à 3 s et 5 s (bilan à 7 s) ; si l'écran d'appel est passé par-dessus
        // entre-temps, on la remet devant encore. Chaque essai est noté dans le journal.
        Handler h = new Handler(Looper.getMainLooper());
        for (int ms : new int[] { 1500, 3000, 5000, 7000 }) {
            h.postDelayed(() -> {
                String r = devant ? "déjà devant" : "remise devant";
                if (!devant && ms < 7000) {
                    Intent i = new Intent(getContext(), MainActivity.class);
                    i.addFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT | Intent.FLAG_ACTIVITY_NEW_TASK);
                    try { getContext().startActivity(i); } catch (Exception e) { r = e.getClass().getSimpleName(); }
                }
                com.getcapacitor.JSObject o = new com.getcapacitor.JSObject();
                o.put("ms", ms);
                o.put("resultat", ms < 7000 ? r : (devant ? "devant à la fin" : "PAS devant à la fin"));
                notifyListeners("essai", o, true);
            }, ms);
        }
        call.resolve();
    }
}

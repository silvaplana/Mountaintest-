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

    /** Fin de la fenêtre où l'appli se remet devant dès que l'écran d'appel la recouvre (ms, horloge système). */
    private long garderDevantJusqua = 0;
    private final Handler h = new Handler(Looper.getMainLooper());

    @Override
    protected void handleOnPause() {
        devant = false;
        // Seb (3/12) : « pendant l'appel mon appli devant ». L'écran Téléphone vient de la recouvrir : on revient aussitôt.
        if (System.currentTimeMillis() < garderDevantJusqua) h.postDelayed(() -> revenir("recouverte"), 400);
    }

    /** « Afficher par-dessus les autres applis » : sans elle, Android peut refuser que l'appli se remette devant. */
    @PluginMethod
    public void peutRevenir(PluginCall call) {
        com.getcapacitor.JSObject r = new com.getcapacitor.JSObject();
        r.put("oui", android.os.Build.VERSION.SDK_INT < 23 || android.provider.Settings.canDrawOverlays(getContext()));
        call.resolve(r);
    }

    /** Ouvre le réglage « Afficher par-dessus les autres applis » de Mountain Buddies. */
    @PluginMethod
    public void autoriserRetour(PluginCall call) {
        Intent i = new Intent(android.provider.Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + getContext().getPackageName()));
        try { getActivity().startActivity(i); } catch (Exception e) { getActivity().startActivity(new Intent(android.provider.Settings.ACTION_MANAGE_OVERLAY_PERMISSION)); }
        call.resolve();
    }

    private void revenir(String pourquoi) {
        if (devant) return;
        Intent i = new Intent(getContext(), MainActivity.class);
        i.addFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT | Intent.FLAG_ACTIVITY_NEW_TASK);
        String r = "remise devant";
        try { getContext().startActivity(i); } catch (Exception e) { r = e.getClass().getSimpleName(); }
        noter(pourquoi + " : " + r);
    }

    private void noter(String texte) {
        com.getcapacitor.JSObject o = new com.getcapacitor.JSObject();
        o.put("texte", texte);
        notifyListeners("essai", o, true);
    }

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
        // Pendant 10 s, chaque fois que l'écran Téléphone recouvre l'appli, elle revient devant (handleOnPause) ; plus
        // tard, si on va soi-même sur l'écran d'appel (raccrocher, haut-parleur), on y reste. Filet : un essai à 1,5 s
        // et 3 s, bilan à 6 s dans le journal.
        garderDevantJusqua = System.currentTimeMillis() + 10_000;
        boolean dessus = android.os.Build.VERSION.SDK_INT < 23 || android.provider.Settings.canDrawOverlays(getContext());
        noter("appel lancé, afficher par-dessus : " + (dessus ? "oui" : "non"));
        h.postDelayed(() -> revenir("1,5 s"), 1500);
        h.postDelayed(() -> revenir("3 s"), 3000);
        h.postDelayed(() -> noter(devant ? "devant à 6 s" : "PAS devant à 6 s"), 6000);
        call.resolve();
    }
}

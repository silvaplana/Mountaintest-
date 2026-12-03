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
        // L'écran d'appel s'est ouvert : on remet l'appli devant (le son de l'appel continue).
        new Handler(Looper.getMainLooper()).postDelayed(() -> {
            Intent devant = new Intent(getContext(), MainActivity.class);
            devant.addFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT | Intent.FLAG_ACTIVITY_NEW_TASK);
            try { getContext().startActivity(devant); } catch (Exception ignore) { }
        }, call.getInt("devantMs", 1500));
        call.resolve();
    }
}

package fr.assomoutain.rando;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.File;
import java.util.ArrayList;

/**
 * Appareil.prendre({ lon, lat }) : l'appareil photo de l'appli pendant une trace (AppareilActivity, §7.41).
 * Rend les chemins des photos prises (dans le cache, un dossier par ouverture, vidé au bout d'une heure).
 */
@CapacitorPlugin(name = "Appareil", permissions = { @Permission(alias = "camera", strings = { Manifest.permission.CAMERA }) })
public class AppareilPlugin extends Plugin {
    @PluginMethod
    public void prendre(PluginCall call) {
        if (getPermissionState("camera") != PermissionState.GRANTED) {
            requestPermissionForAlias("camera", call, "cameraDemandee");
            return;
        }
        ouvrir(call);
    }

    @PermissionCallback
    private void cameraDemandee(PluginCall call) {
        if (getPermissionState("camera") == PermissionState.GRANTED) ouvrir(call);
        else call.reject("Il faut autoriser l'appareil photo");
    }

    private void ouvrir(PluginCall call) {
        // Un dossier par ouverture : rouvrir l'appareil pendant que l'appli prépare encore les photos d'avant ne doit
        // pas les effacer (Seb, 5/12). Les dossiers de plus d'une heure sont vidés.
        File racine = new File(getContext().getCacheDir(), "appareil");
        File[] vieux = racine.listFiles();
        long maintenant = System.currentTimeMillis();
        if (vieux != null) for (File d : vieux) if (maintenant - d.lastModified() > 3600_000L) effacer(d);
        File dossier = new File(racine, String.valueOf(maintenant));
        Intent i = new Intent(getContext(), AppareilActivity.class).putExtra(AppareilActivity.DOSSIER, dossier.getAbsolutePath());
        Double lon = call.getDouble("lon"), lat = call.getDouble("lat");
        if (lon != null && lat != null) i.putExtra(AppareilActivity.LON, lon.doubleValue()).putExtra(AppareilActivity.LAT, lat.doubleValue());
        startActivityForResult(call, i, "prises");
    }

    private static void effacer(File f) {
        File[] l = f.listFiles();
        if (l != null) for (File x : l) effacer(x);
        f.delete();
    }

    @ActivityCallback
    private void prises(PluginCall call, ActivityResult r) {
        if (call == null) return;
        JSArray chemins = new JSArray();
        Intent data = r.getData();
        ArrayList<String> l = r.getResultCode() == Activity.RESULT_OK && data != null ? data.getStringArrayListExtra(AppareilActivity.CHEMINS) : null;
        if (l != null) for (String c : l) chemins.put(c);
        JSObject o = new JSObject();
        o.put("chemins", chemins);
        call.resolve(o);
    }
}

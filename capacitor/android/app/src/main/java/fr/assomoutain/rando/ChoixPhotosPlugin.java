package fr.assomoutain.rando;

import android.Manifest;
import android.app.Activity;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.MediaStore;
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
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.List;

/**
 * 📍 Choisir des photos pour l'album en gardant le lieu de prise de vue (Seb, 3/12). Le choix de photos de la page
 * (input file) passe par le sélecteur d'Android, qui efface le lieu. Ici : la permission « position des médias »
 * (ACCESS_MEDIA_LOCATION, demandée une fois), puis le choix de fichiers d'Android (ACTION_OPEN_DOCUMENT) et la photo
 * d'origine (setRequireOriginal). Pas de lecture de la galerie : le Play Store la refuse (Seb, 27/11).
 * Les photos sont recopiées dans le cache, leurs chemins partent vers le JavaScript (comme PhotosRecuesPlugin).
 */
@CapacitorPlugin(name = "ChoixPhotos", permissions = { @Permission(alias = "lieu", strings = { Manifest.permission.ACCESS_MEDIA_LOCATION }) })
public class ChoixPhotosPlugin extends Plugin {
    private static final int MAX = 50;

    @PluginMethod
    public void choisir(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 29 && getPermissionState("lieu") == PermissionState.PROMPT) {
            requestPermissionForAlias("lieu", call, "lieuDemande");
            return;
        }
        ouvrir(call);
    }

    /** Accordée ou non, on ouvre le choix : sans la permission, les photos arrivent sans leur lieu. */
    @PermissionCallback
    private void lieuDemande(PluginCall call) { ouvrir(call); }

    private void ouvrir(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType("image/*");
        i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        startActivityForResult(call, i, "choisies");
    }

    @ActivityCallback
    private void choisies(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        List<Uri> uris = new ArrayList<>();
        if (result.getResultCode() == Activity.RESULT_OK && data != null) {
            ClipData clip = data.getClipData();
            if (clip != null) for (int k = 0; k < clip.getItemCount(); k++) uris.add(clip.getItemAt(k).getUri());
            else if (data.getData() != null) uris.add(data.getData());
        }
        boolean lieu = Build.VERSION.SDK_INT < 29 || getPermissionState("lieu") == PermissionState.GRANTED;
        Context ctx = getContext();
        new Thread(() -> {
            File dossier = new File(ctx.getCacheDir(), "photos-choisies");
            dossier.mkdirs();
            File[] vieux = dossier.listFiles();
            if (vieux != null) for (File f : vieux) f.delete();
            JSArray chemins = new JSArray();
            long t = System.currentTimeMillis();
            for (int k = 0; k < uris.size() && k < MAX; k++) {
                File f = new File(dossier, t + "-" + k + ".jpg");
                try (InputStream in = ouvrirOriginal(ctx, uris.get(k)); OutputStream out = new FileOutputStream(f)) {
                    if (in == null) continue;
                    byte[] buf = new byte[64 * 1024];
                    int n;
                    while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                    chemins.put(f.getAbsolutePath());
                } catch (Exception ignored) { /* photo illisible : on passe à la suivante */ }
            }
            JSObject r = new JSObject();
            r.put("chemins", chemins);
            r.put("lieu", lieu);
            call.resolve(r);
        }).start();
    }

    /**
     * La photo d'origine, lieu compris : d'abord par la médiathèque (setRequireOriginal), sinon le fichier choisi tel
     * quel. Chaque essai peut être refusé selon le téléphone : on passe au suivant.
     */
    private static InputStream ouvrirOriginal(Context ctx, Uri uri) throws Exception {
        if (Build.VERSION.SDK_INT >= 29) {
            try {
                Uri media = MediaStore.getMediaUri(ctx, uri);
                if (media != null) return ctx.getContentResolver().openInputStream(MediaStore.setRequireOriginal(media));
            } catch (Exception ignored) { /* pas une photo de la médiathèque, ou accès refusé */ }
            try {
                return ctx.getContentResolver().openInputStream(MediaStore.setRequireOriginal(uri));
            } catch (Exception ignored) { /* ce fournisseur ne connaît pas « requireOriginal » */ }
        }
        return ctx.getContentResolver().openInputStream(uri);
    }
}

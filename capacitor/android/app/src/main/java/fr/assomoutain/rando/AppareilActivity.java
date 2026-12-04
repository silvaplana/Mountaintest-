package fr.assomoutain.rando;

import android.content.ContentValues;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.location.Location;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.ScaleGestureDetector;
import android.view.View;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.TextView;
import androidx.annotation.NonNull;
import androidx.appcompat.app.AppCompatActivity;
import androidx.camera.core.Camera;
import androidx.camera.core.CameraSelector;
import androidx.camera.core.FocusMeteringAction;
import androidx.camera.core.ImageCapture;
import androidx.camera.core.ImageCaptureException;
import androidx.camera.core.Preview;
import androidx.camera.core.ZoomState;
import androidx.camera.lifecycle.ProcessCameraProvider;
import androidx.camera.view.PreviewView;
import androidx.core.content.ContextCompat;
import com.google.common.util.concurrent.ListenableFuture;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;

/**
 * Appareil photo de l'appli, pendant une trace (Seb, 4/12 ; spec/buddies.md §7.41). On prend autant de photos qu'on
 * veut sans rien trier : chacune est gardée pour l'appli (avec le lieu donné par le GPS de l'appli) et recopiée dans
 * la galerie du téléphone (dossier Mountain Buddies), sans lire la galerie, ce que le Play Store refuse.
 * « Terminé » (ou Retour) rend la liste des photos prises à AppareilPlugin.
 * Écran : l'image en plein écran, deux doigts pour zoomer, un toucher pour la mise au point ; en bas Terminé, le
 * déclencheur rond, le nombre de photos prises.
 */
public class AppareilActivity extends AppCompatActivity {
    static final String CHEMINS = "chemins", DOSSIER = "dossier", LON = "lon", LAT = "lat";

    private final ArrayList<String> chemins = new ArrayList<>();
    private ImageCapture capture;
    private Camera camera;
    private PreviewView vue;
    private TextView compte;
    private View eclair;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON | WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED);
        FrameLayout racine = new FrameLayout(this);
        racine.setBackgroundColor(Color.BLACK);
        vue = new PreviewView(this);
        racine.addView(vue, new FrameLayout.LayoutParams(-1, -1));
        eclair = new View(this);
        eclair.setBackgroundColor(Color.WHITE);
        eclair.setAlpha(0f);
        racine.addView(eclair, new FrameLayout.LayoutParams(-1, -1));

        // Déclencheur : grand rond blanc cerclé, au milieu en bas.
        View declencheur = new View(this);
        GradientDrawable rond = new GradientDrawable();
        rond.setShape(GradientDrawable.OVAL);
        rond.setColor(Color.WHITE);
        rond.setStroke(dp(5), Color.parseColor("#3e5368"));
        declencheur.setBackground(rond);
        declencheur.setContentDescription("Prendre la photo");
        declencheur.setOnClickListener(v -> prendre());
        FrameLayout.LayoutParams pd = new FrameLayout.LayoutParams(dp(78), dp(78), Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL);
        pd.bottomMargin = dp(40);
        racine.addView(declencheur, pd);

        TextView fini = texte("Terminé");
        fini.setOnClickListener(v -> finir());
        FrameLayout.LayoutParams pf = new FrameLayout.LayoutParams(-2, dp(56), Gravity.BOTTOM | Gravity.START);
        pf.bottomMargin = dp(51); pf.leftMargin = dp(16);
        racine.addView(fini, pf);

        compte = texte("");
        compte.setVisibility(View.INVISIBLE);
        FrameLayout.LayoutParams pc = new FrameLayout.LayoutParams(-2, dp(56), Gravity.BOTTOM | Gravity.END);
        pc.bottomMargin = dp(51); pc.rightMargin = dp(16);
        racine.addView(compte, pc);
        setContentView(racine);

        ScaleGestureDetector pince = new ScaleGestureDetector(this, new ScaleGestureDetector.SimpleOnScaleGestureListener() {
            @Override public boolean onScale(@NonNull ScaleGestureDetector d) {
                if (camera == null) return false;
                ZoomState z = camera.getCameraInfo().getZoomState().getValue();
                if (z != null) camera.getCameraControl().setZoomRatio(Math.max(z.getMinZoomRatio(), Math.min(z.getMaxZoomRatio(), z.getZoomRatio() * d.getScaleFactor())));
                return true;
            }
        });
        vue.setOnTouchListener((v, ev) -> {
            pince.onTouchEvent(ev);
            if (ev.getAction() == MotionEvent.ACTION_UP && ev.getPointerCount() == 1 && !pince.isInProgress() && camera != null) {
                camera.getCameraControl().startFocusAndMetering(
                    new FocusMeteringAction.Builder(vue.getMeteringPointFactory().createPoint(ev.getX(), ev.getY())).build());
                v.performClick();
            }
            return true;
        });

        ListenableFuture<ProcessCameraProvider> f = ProcessCameraProvider.getInstance(this);
        f.addListener(() -> {
            try {
                ProcessCameraProvider p = f.get();
                Preview apercu = new Preview.Builder().build();
                apercu.setSurfaceProvider(vue.getSurfaceProvider());
                capture = new ImageCapture.Builder().setCaptureMode(ImageCapture.CAPTURE_MODE_MAXIMIZE_QUALITY).build();
                p.unbindAll();
                camera = p.bindToLifecycle(this, CameraSelector.DEFAULT_BACK_CAMERA, apercu, capture);
            } catch (Exception e) {
                compte.setText("Appareil photo indisponible");
                compte.setVisibility(View.VISIBLE);
            }
        }, ContextCompat.getMainExecutor(this));
    }

    private void prendre() {
        if (capture == null) return;
        File dossier = new File(getIntent().getStringExtra(DOSSIER));
        dossier.mkdirs();
        File f = new File(dossier, System.currentTimeMillis() + ".jpg");
        ImageCapture.Metadata m = new ImageCapture.Metadata();
        Intent i = getIntent();
        if (i.hasExtra(LAT) && i.hasExtra(LON)) {
            Location l = new Location("appli");
            l.setLatitude(i.getDoubleExtra(LAT, 0));
            l.setLongitude(i.getDoubleExtra(LON, 0));
            l.setTime(System.currentTimeMillis());
            m.setLocation(l);
        }
        eclair.setAlpha(0.8f);
        eclair.animate().alpha(0f).setDuration(180).start();
        capture.takePicture(new ImageCapture.OutputFileOptions.Builder(f).setMetadata(m).build(), ContextCompat.getMainExecutor(this),
            new ImageCapture.OnImageSavedCallback() {
                @Override public void onImageSaved(@NonNull ImageCapture.OutputFileResults r) {
                    chemins.add(f.getAbsolutePath());
                    compte.setText(String.valueOf(chemins.size()));
                    compte.setVisibility(View.VISIBLE);
                    new Thread(() -> versGalerie(f)).start();
                }
                @Override public void onError(@NonNull ImageCaptureException e) {
                    compte.setText("Photo ratée");
                    compte.setVisibility(View.VISIBLE);
                }
            });
    }

    /** Une copie dans la galerie (Images/Mountain Buddies) : la photo y reste même si on l'enlève au tri. */
    private void versGalerie(File f) {
        if (Build.VERSION.SDK_INT < 29) return; // avant Android 10, il faudrait une permission de plus
        ContentValues v = new ContentValues();
        v.put(MediaStore.Images.Media.DISPLAY_NAME, "MB_" + f.getName());
        v.put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg");
        v.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/Mountain Buddies");
        try {
            Uri u = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, v);
            if (u == null) return;
            try (InputStream in = new FileInputStream(f); OutputStream out = getContentResolver().openOutputStream(u)) {
                if (out == null) return;
                byte[] buf = new byte[64 * 1024];
                int n;
                while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            }
        } catch (Exception ignored) { /* la photo reste pour l'appli */ }
    }

    private void finir() {
        setResult(RESULT_OK, new Intent().putStringArrayListExtra(CHEMINS, chemins));
        finish();
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() { finir(); }

    private TextView texte(String s) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextColor(Color.WHITE);
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, 18);
        t.setGravity(Gravity.CENTER);
        t.setMinWidth(dp(56));
        t.setPadding(dp(14), 0, dp(14), 0);
        GradientDrawable fond = new GradientDrawable();
        fond.setCornerRadius(dp(28));
        fond.setColor(Color.parseColor("#88000000"));
        t.setBackground(fond);
        return t;
    }

    private int dp(int v) { return Math.round(v * getResources().getDisplayMetrics().density); }
}

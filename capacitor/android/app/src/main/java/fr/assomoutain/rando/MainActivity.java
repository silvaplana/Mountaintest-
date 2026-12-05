package fr.assomoutain.rando;

import android.os.Bundle;
import android.view.KeyEvent;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    // 🐞 Volume + et − ensemble = « Un souci » avec la capture de l'écran (Seb, 3/12, phase de test).
    // Moment où chaque bouton a été enfoncé (-1 : relâché). Deux appuis à moins d'une seconde suffisent : un
    // relâchement perdu (appli passée derrière, panneau de volume…) ne bloque plus le geste, il se périme.
    private long basPlus = -1, basMoins = -1;
    private boolean accord;

    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        int k = e.getKeyCode();
        if (k == KeyEvent.KEYCODE_VOLUME_UP || k == KeyEvent.KEYCODE_VOLUME_DOWN) {
            boolean plus = k == KeyEvent.KEYCODE_VOLUME_UP;
            if (e.getAction() == KeyEvent.ACTION_UP) {
                if (plus) basPlus = -1; else basMoins = -1;
                if (accord) { if (basPlus < 0 && basMoins < 0) accord = false; return true; }
            } else if (e.getAction() == KeyEvent.ACTION_DOWN) {
                if (e.getRepeatCount() == 0) {
                    long t = e.getEventTime(), autre = plus ? basMoins : basPlus;
                    if (plus) basPlus = t; else basMoins = t;
                    if (autre < 0 || t - autre >= 1000) accord = false;
                    else if (!accord) {
                        accord = true;
                        CaptureEcranPlugin.deuxVolumes();
                    }
                }
                if (accord) return true; // le second bouton ne change pas le son
            }
        }
        return super.dispatchKeyEvent(e);
    }

    // Capture d'écran faite avec les boutons du téléphone (Android 14+, Seb, 5/12) : l'appli l'apprend et ouvre
    // « Support Seb ». Gardé en Object : la classe n'existe pas avant Android 14.
    private Object surCapture;

    @Override
    public void onStart() {
        super.onStart();
        if (android.os.Build.VERSION.SDK_INT >= 34) {
            try {
                android.app.Activity.ScreenCaptureCallback c = CaptureEcranPlugin::captureSysteme;
                registerScreenCaptureCallback(getMainExecutor(), c);
                surCapture = c;
            } catch (Exception e) { /* permission refusée : pas de détection, les autres gestes restent */ }
        }
    }

    @Override
    public void onStop() {
        if (android.os.Build.VERSION.SDK_INT >= 34 && surCapture != null) {
            try { unregisterScreenCaptureCallback((android.app.Activity.ScreenCaptureCallback) surCapture); } catch (Exception e) { /* rien */ }
            surCapture = null;
        }
        super.onStop();
    }

    @Override
    public void onWindowFocusChanged(boolean focus) {
        super.onWindowFocusChanged(focus);
        if (!focus) { basPlus = basMoins = -1; accord = false; }
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // 💥 Plantages : l'attrapeur, et pourquoi la dernière session s'est arrêtée (Crashs.java).
        Crashs.installer(this);
        // Plugins maison : à enregistrer avant super.onCreate().
        registerPlugin(EcoLocationPlugin.class);
        registerPlugin(BenchLogPlugin.class);
        registerPlugin(BatterySettingsPlugin.class);
        registerPlugin(PocketModePlugin.class);
        registerPlugin(PhotoPlugin.class);
        registerPlugin(WeatherPlugin.class);
        registerPlugin(StorageUsagePlugin.class);
        registerPlugin(TraceFilePlugin.class);
        registerPlugin(PhotosRecuesPlugin.class);
        registerPlugin(ChoixPhotosPlugin.class);
        registerPlugin(AppareilPlugin.class);
        registerPlugin(TraceWakePlugin.class);
        registerPlugin(TraceSharePlugin.class);
        registerPlugin(BuddiesPlugin.class);
        registerPlugin(VraiAppelPlugin.class);
        registerPlugin(CaptureEcranPlugin.class);
        Saveur.plugins(this);
        super.onCreate(savedInstanceState);
        // ⛶ Plein écran des vidéos (Capacitor le refuse par défaut).
        getBridge().getWebView().setWebChromeClient(new PleinEcranVideo(getBridge(), this));
        // APK : mise à jour par GitHub ; Play Store : rien (Saveur.java de chaque build).
        Saveur.demarrer(this);
        // Languette des icônes au milieu des bords (Seb, 5/12) : le geste « retour » d'Android n'y est pas pris (160 dp
        // de haut, sous la limite de 200 dp par bord) ; il marche toujours au-dessus et en dessous.
        if (android.os.Build.VERSION.SDK_INT >= 29) {
            final android.view.View vue = getBridge().getWebView();
            vue.addOnLayoutChangeListener((v, l, t, r, b, ol, ot, or, ob) -> {
                float dp = v.getResources().getDisplayMetrics().density;
                int h = (int) (160 * dp), w = (int) (48 * dp), mid = (b - t) / 2;
                v.setSystemGestureExclusionRects(java.util.Arrays.asList(
                    new android.graphics.Rect(0, mid - h / 2, w, mid + h / 2),
                    new android.graphics.Rect(r - l - w, mid - h / 2, r - l, mid + h / 2)));
            });
        }
        // Mode poche : écran noir dans la poche, rallumage à plat ou par deux secousses.
        PocketMode.init(this);
        // 📞 Ouverte par un appel qui sonne (AppelService) : par-dessus l'écran verrouillé, écran allumé.
        if (getIntent() != null && getIntent().hasExtra("appel") && android.os.Build.VERSION.SDK_INT >= 27) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        }
    }
}

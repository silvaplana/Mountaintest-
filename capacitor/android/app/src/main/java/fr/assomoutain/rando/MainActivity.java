package fr.assomoutain.rando;

import android.os.Bundle;
import android.view.KeyEvent;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    // 🐞 Volume + et − ensemble = « Un souci » avec la capture de l'écran (Seb, 3/12, phase de test).
    private boolean volPlus, volMoins;

    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        int k = e.getKeyCode();
        if (k == KeyEvent.KEYCODE_VOLUME_UP || k == KeyEvent.KEYCODE_VOLUME_DOWN) {
            boolean bas = e.getAction() == KeyEvent.ACTION_DOWN;
            boolean deja = volPlus && volMoins;
            if (k == KeyEvent.KEYCODE_VOLUME_UP) volPlus = bas; else volMoins = bas;
            if (volPlus && volMoins) {
                if (!deja && e.getRepeatCount() == 0) CaptureEcranPlugin.deuxVolumes();
                return true; // le second bouton ne change pas le son
            }
        }
        return super.dispatchKeyEvent(e);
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
        // Mode poche : écran noir dans la poche, rallumage à plat ou par deux secousses.
        PocketMode.init(this);
        // 📞 Ouverte par un appel qui sonne (AppelService) : par-dessus l'écran verrouillé, écran allumé.
        if (getIntent() != null && getIntent().hasExtra("appel") && android.os.Build.VERSION.SDK_INT >= 27) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        }
    }
}

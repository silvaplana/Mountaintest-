package fr.assomoutain.rando;

import android.app.admin.DeviceAdminReceiver;

/**
 * Droit « verrouiller l'écran » (administrateur de l'appareil, politique force-lock seulement) : pendant une trace,
 * un double tap sur la carte éteint vraiment l'écran, pour la batterie (Seb, 5/12). Android ne laisse pas une appli
 * ordinaire éteindre l'écran autrement. Rien d'autre n'est demandé ni utilisé.
 */
public class EcranAdmin extends DeviceAdminReceiver { }

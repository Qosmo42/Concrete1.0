# Mettre à jour les offres Revolut (section Magasins)

1. Sur ton iPhone, ouvre Revolut > RevPoints > Magasins > Brands.
2. Lance l'enregistrement de l'écran (Centre de contrôle) et fais défiler toute la liste lentement, jusqu'en bas.
3. Envoie la vidéo à Claude, ou lance toi-même :

```
brew install tesseract ffmpeg
pip3 install opencv-python pytesseract
python3 outils/scan_magasins.py ~/Downloads/enregistrement.mov --formule ultra --date 2026-12-20 --sortie offres.json
```

4. Recharge l'extension dans chrome://extensions.

Le script lit chaque badge « N / €1 », fusionne les doublons par vote majoritaire et
convertit le taux en multiplicateur selon ta formule. Les marchands nouveaux sans
adresse de site connue sont listés : ajoute-les dans `outils/domaines.json`.

Test du 20/12/2026 sur 16 captures : 138 taux sur 142 identiques à la saisie manuelle.
Les écarts viennent des lignes coupées en bas d'écran, que la vidéo règle.

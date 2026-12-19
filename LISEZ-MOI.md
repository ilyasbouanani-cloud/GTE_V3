# Conso GTE — suivi de consommation (électrique vs essence)

Application web installable (PWA), sans compte, sans serveur de données, sans publicité ni statistiques.
Les données restent dans le stockage local de l'iPhone. Technologie : HTML, CSS et JavaScript simples, sans dépendance ni étape de compilation.

## Contenu du dossier
- `index.html`, `css/style.css`, `js/app.js` : l'interface
- `js/calc.js` : les calculs (mêmes formules que le classeur)
- `js/importer.js` + `vendor/` : lecture des PDF et CSV
- `sw.js` + `manifest.webmanifest` + `icons/` : installation et mode hors connexion

## 1. Essayer sur ton ordinateur
Dans le dossier : `python3 -m http.server 8080`, puis ouvre http://localhost:8080

## 2. La rendre accessible depuis l'iPhone
Safari n'active le mode hors connexion et l'installation « comme une app » que sur une adresse **HTTPS**.
Il faut donc déposer ces fichiers (statiques, sans données) sur un hébergement HTTPS gratuit. Au choix :
- **Netlify Drop** (app.netlify.com/drop) : glisser-déposer le dossier, tu obtiens une adresse en `https://…`
- **GitHub Pages** ou **Cloudflare Pages** : publier le dossier comme site statique

L'hébergeur ne sert que les fichiers de l'application. Tes données ne quittent jamais l'iPhone.
(Une adresse locale en `http://192.168…` permet d'afficher l'app, mais pas de l'utiliser hors connexion.)

## 3. Installer sur l'iPhone
1. Ouvre l'adresse HTTPS dans **Safari**.
2. Bouton **Partager** → **Sur l'écran d'accueil** → **Ajouter**.
3. Lance l'app **depuis l'icône**. Après une première ouverture avec réseau, elle marche hors connexion.

⚠️ Les données de Safari et celles de l'icône d'écran d'accueil sont séparées : saisis tout depuis l'icône.

## 4. Sauvegarde
Réglages → **Exporter la sauvegarde (.json)** (enregistrer dans Fichiers). **Importer** permet de fusionner ou de remplacer.
Un export `.csv` est aussi disponible pour Excel. Pense à sauvegarder régulièrement : si l'app est supprimée de l'iPhone, les données le sont aussi.

## 5. Mettre à jour l'application
Remplace les fichiers sur l'hébergeur (GitHub) et change `conso-gte-v8` en `v9` dans `sw.js` (le numéro doit changer à chaque version). À l'ouverture suivante, l'app détecte la nouvelle version, se met à jour et se recharge toute seule.
Les données déjà saisies (anciennes recharges maison / extérieur / pleins) sont converties automatiquement au nouveau format.

## Import de relevés (PDF ou CSV)
Ajouter → **Choisir un PDF ou un CSV…** (plusieurs fichiers possibles). Tout est lu sur l'iPhone, rien n'est envoyé.
Formats reconnus automatiquement :
- **Facture Ze-Watt** (PDF) : une entrée par recharge, kWh et prix TTC ;
- **Rapport de sessions Wallbox** (PDF) : une entrée par session, avec contrôle du total du document ;
- **Reçu Electroverse** (PDF, ex. Belib') : kWh consommés et montant payé ;
- **CSV** : colonnes reconnues par leur nom (date, kWh ou km ou litres, coût…). Un modèle est téléchargeable dans l'app.
Un écran de vérification s'affiche avant l'ajout : lignes à cocher, doublons détectés (un même fichier réimporté ne crée rien de plus), option « regrouper par jour ».
La lecture des PDF utilise pdf.js (licence Apache 2.0, dossier `vendor/`), embarqué dans l'app.

## Saisie
- **Électricité** : quantité en kWh ou en km, coût en €/kWh ou en prix total. Les km et les kWh se convertissent avec 31 km pour 7 kWh.
- **Essence** : litres, coût en €/L ou en prix total.
- Résultats et comparaison avec le SP98 et le diesel (mêmes km) recalculés à chaque frappe.

## Seuils de couleur
Coût électrique aux 100 km : **orange** dès qu'il atteint celui du diesel, **rouge** dès qu'il atteint celui du SP98 (prix au litre × consommation fixe : 6,1 L/100 km pour le SP98, 5,3 pour le diesel). Les prix au litre sont modifiables dans Réglages.

## Calculs (références au classeur « GTE »)
| Calcul | Formule | Cellule |
|---|---|---|
| Km ↔ kWh | km = kWh × 31 ÷ 7 | E2 |
| Coût recharge | €/kWh × kWh, ou prix total saisi | G2 |
| €/kWh payé | coût ÷ kWh (le 3,8 du classeur est remplacé par 31/7) | F3 |
| €/100 km électrique | coût × 100 ÷ km | H2, H3 |
| €/100 km carburant (référence) | €/L × L/100 km | K2, K3 |
| Durée, minutes, prix (au temps) | kWh ÷ kW ; × 60 ; × €/min | F6, G6, H6 |
| Gain (ajout) | coût des mêmes km en carburant − coût électrique payé | — |

Ajouts par rapport au classeur : gain cumulé contre SP98 et diesel, courbes, seuils de couleur, saisie en km ou kWh, équivalent €/kWh dans le simulateur.
Non repris : la cellule B6 (8,4), utilisée par aucune formule.


## Simulateur, historique, accueil (V5)
- **Simulateur** : énergie en kWh ou en km, prix à la minute, au kWh ou au total ; puissance fixe de 3,7 kW. Le prix passe en orange (≥ diesel) ou en rouge (≥ SP98) selon le coût aux 100 km, avec le tableau « mêmes km en essence ».
- **Historique** : barre de recherche (date, lieu, montant, type).
- **Accueil** : carte « Prix du kWh comparé à l'essence » ; le bloc « Dernières entrées » est retiré.
- **Réglages** : prix au litre et consommation (L/100 km) du SP98 et du diesel sont modifiables.

## Prix des carburants automatiques (V6)
- À chaque ouverture (si l'option est activée dans Réglages), l'app interroge les données publiques « Prix des carburants en France » (data.economie.gouv.fr) et remplace les prix au litre **SP98** et **gazole** par le prix **le plus bas** parmi les stations du code postal (91090 par défaut ; repli sur le département si aucune station du code postal n'a les deux prix).
- C'est la seule requête réseau de l'app : aucune donnée personnelle n'est envoyée (ton adresse IP est visible du serveur, comme pour tout site). Hors ligne ou en cas d'erreur, les derniers prix sont conservés.
- Désactive l'option pour garder des prix saisis à la main. Les consommations (L/100 km) restent les tiennes.
- Accueil : liens vers Electroverse, Chargemap et Ze-Watt.

## Historique des prix et logos (V7)
- L'app garde **un relevé de prix SP98 / gazole par jour** (mise à jour automatique ou saisie manuelle). Chaque recharge est comparée au prix du carburant **de son jour** (avant le premier relevé : le plus ancien connu). Les moyennes de l'accueil, les courbes (seuils orange/rouge qui bougent dans le temps), l'historique et l'export CSV suivent cette règle. Le simulateur et l'ajout d'une entrée utilisent le prix de la date choisie.
- Logos : dépose `electroverse.png`, `chargemap.png` et `zewatt.png` dans `icons/logos/` (fond transparent, ~200 px de large). Sans fichier, le nom de l'appli s'affiche à la place.

- Couleurs des trois boutons d'applis : à la fin de `css/style.css` (`.ap-electroverse`, `.ap-chargemap`, `.ap-zewatt`). Le lien Electroverse ouvre sa fiche App Store (l'appli si elle est installée).

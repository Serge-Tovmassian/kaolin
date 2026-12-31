# KAOLIN

Simulateur de tir dans le navigateur, fait par un fan de Rob Run : entraînement seul et duel 1 contre 1 par code d'invitation. Il reprend les chiffres publics du jeu (dégâts, dispersion, recul, cadence, vitesses), mais tous les dessins, modèles 3D, animations et sons sont créés pour KAOLIN.

## Commandes

| Commande | Effet |
|---|---|
| `npm install` | installe les dépendances (à faire une fois) |
| `npm run dev -- --port 5178 --strictPort` | lance le jeu sur http://localhost:5178 |
| `npm test` | vérifie les règles du jeu (`node --test`, sans navigateur) |
| `npm run build` | prépare la version à publier dans `dist/` |

Outils : JavaScript sans framework, Vite 8, three.js 0.188 (3D), PeerJS 1.5 (duel). Développé avec Node 24.

## Où trouver quoi

Règles du jeu, sans affichage, donc testables :

- `src/sim.js` : tir, dispersion, recul, dégâts, gilets, déplacements, collisions, plans des zones.
- `src/weapons.json` : les chiffres de chaque arme et de chaque version (Mk1, Mk2, Mk3).
- `src/traffic.js` : forme, masse, moteur et conduite des voitures (`CARS`, `DRIVE`).

Affichage et son :

- `src/main.js` : assemble tout (réglages, scène, tir, affichage, duel, clavier et souris, menu). Des titres `// ----------` séparent les parties.
- `src/guns.js`, `src/people.js`, `src/cars.js` : modèles 3D sculptés par le code. `src/models.js` : décor.
- `src/shots.js` : sons de tir calculés, sans enregistrement.
- `src/crosshair.js` : lecture d'un code de viseur Rob Run (`TPC1-…`).
- `src/net.js` : liaison directe entre deux navigateurs. `index.html`, `src/style.css` : page et menu.

Tests : `test/sim.test.js`, `test/crosshair.test.js`.

## Comment une balle est calculée

1. `stepFire` (sim.js) décide si un tir part, selon la cadence, et avec quelle dispersion (« bloom »).
2. `shoot` (main.js) lance un rayon par balle ou par plomb. `trace` cherche la cible ; la tôle des voitures arrête la balle, les vitres la laissent passer.
3. `damageAt` donne les dégâts selon la distance, `hurt` les retire du gilet, puis de la vie.
4. `kick` et `stepRecoil` font monter puis redescendre la visée.

## Règles à respecter

- **Droits** : n'ajouter aucun modèle, image, animation, son ou code venant de Rob Run ou d'un autre site. Seuls les chiffres publiés sont repris. Garder `src/weapons.LICENSE.txt` (licence MIT des données).
- **Chiffres** : ne pas changer une valeur d'arme ou de voiture « au ressenti ». Citer une source et mettre à jour le test correspondant.
- **Logique dans `sim.js` ou `traffic.js`**, jamais dans l'affichage, pour qu'elle reste testable.
- **Temps** : tout calcul passe par `dt` ; le résultat doit être le même à 60 et à 240 images par seconde.
- **Duel** : la personne qui crée la partie arbitre. Tout message reçu de l'autre joueur est vérifié avant usage (`num`, `sanitizeWeapons`, `isBody`).
- **Simplicité** : pas de nouvelle dépendance si quelques lignes suffisent. Un raccourci volontaire se note `ponytail: <raccourci> — limite : … — revoir si : …`.
- **Langue** : textes du jeu, commentaires et réponses en français, avec des mots simples.
- Avant de dire « c'est fait » : `npm test`, puis un essai dans le navigateur.
- Ne pas mettre en ligne, pousser sur GitHub ni supprimer de fichier sans accord.

## Choix à connaître

- **Dégâts** : sources en désaccord sur l'arrondi. On suit robrun.city (version du 18 décembre 2026) : arrondi au plus proche, tête = dégâts du corps arrondis × 1,5. Les fusils à pompe se calculent plomb par plomb.
- **Gilets** : pas de réduction des dégâts, sauf le Bastion (25 % en moins, arrondi au-dessus).
- **Distance** : elle change les dégâts, jamais le recul.
- **Unités** : dispersion en centimètres à 50 m, distances en mètres, vitesses en m/s.
- **Écart connu** : RC 5.56 Mk1 à 100 m contre un Bastion, 31 balles au lieu de 32.
- **Non vérifiables sur robrun.city** : LM 249 et PDW90, absents du site.
- **Au jugé, faute de source** : élan, saut, vitesse en diagonale, cadence des animations de marche.

## Essayer sans souris

Dans la console du navigateur en mode développement, `__kaolin.setLocked(true)` simule la souris capturée et `__kaolin.tick(0.01)` avance le jeu de 10 ms. Recharger la page ensuite.

## Sources des chiffres

- Armes : https://github.com/Gaetarra/robrun-stats (MIT), https://robrun.city/weapons/, https://robrun.city/weapons/ttk/
- Voitures : https://robrun.city/vehicles/

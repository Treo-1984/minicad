# Plan ventilation

Éditeur web de petits plans de ventilation : murs, conduits et diffuseurs.

## Démarrer

```bash
npm install
npm run dev      # serveur de développement
npm test         # tests unitaires (Vitest)
npm run build    # compilation dans dist/
```

## Principes d'architecture

- **Unités** : toutes les longueurs du modèle sont stockées en **millimètres**.
  L'impérial (pi-po) et le métrique ne sont que des formats d'affichage.
- **Coordonnées** : le monde est en mm, axe Y vers le bas (comme SVG).
  La conversion monde ↔ écran est isolée dans `src/view/viewport.js`.
- **Fonctions pures** pour la géométrie et les unités : elles sont testées.
- **Rendu SVG** en JavaScript natif, sans framework.

## Structure

```
src/
  units/      formatage des longueurs (mm ↔ pi-po)
  geometry/   grille adaptative, accrochage, segments
  model/      plan (lignes, murs, portes, fenêtres), annulation,
              recherche sous le curseur, sauvegarde locale
  view/       transformation de vue, rendu de la grille et du plan
  main.js     état de l'application, outils et événements
```

- **Plan immuable** : chaque modification produit un nouveau document, ce
  qui rend l'annulation (Ctrl+Z) triviale.
- **Ouvertures** : une porte ou une fenêtre n'a pas de coordonnées propres ;
  elle est rattachée à un mur (position le long du mur). Supprimer le mur
  supprime ses ouvertures.
- **Sauvegarde** : le plan est enregistré automatiquement dans le
  `localStorage` du navigateur et validé à la relecture.

## Raccourcis

| Touche | Action |
| --- | --- |
| L / M / P / F / G | Ligne, Mur, Porte, Fenêtre, Gomme |
| Maj (maintenue) | Segment horizontal ou vertical |
| Échap ou clic droit | Terminer la suite de segments |
| R | Inverser la charnière (outil Porte) |
| Ctrl+Z / Ctrl+Y | Annuler / Rétablir |

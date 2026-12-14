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
  geometry/   grille adaptative, accrochage
  view/       transformation de vue, rendu de la grille
  main.js     état de l'application et événements
```

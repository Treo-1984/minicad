# Plan ventilation

Éditeur web de petits plans de ventilation : murs, conduits et diffuseurs.

## Démarrer

Le mot de passe de connexion n'est pas dans le dépôt. Avant le premier
lancement, copier `.env.example` sous le nom `.env.local` (ignoré par Git)
et y inscrire le mot de passe partagé (`VITE_LOGIN_PASSWORD=…`), puis
redémarrer `npm run dev`. Sans ce fichier, personne ne peut se connecter.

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
  La conversion monde ↔ écran est isolée dans `src/core/view/viewport.js`.
- **Fonctions pures** pour la géométrie et les unités : elles sont testées.
- **Rendu SVG** en JavaScript natif, sans framework.

## Structure : un noyau et des domaines

L'interface est organisée en **onglets par domaine** (Architecture, puis
Ventilation, Contrôle…). Le code suit la même séparation : le noyau ne
connaît aucun élément en particulier, chaque domaine déclare les siens.

```
src/
  core/                 noyau commun à tous les domaines
    auth/               écran de connexion provisoire (identifie, ne protège pas)
    units/              formatage des longueurs (mm ↔ pi-po)
    geometry/           grille adaptative, accrochage, segments
    model/              document, registre des types d'éléments,
                        annulation, sélection, sauvegarde locale
    io/                 fichiers .minicad : format, ouverture, enregistrement
    tools/              registre des domaines et outils, gomme
    ui/                 onglets et barre d'options (ruban), menu Fichier,
                        éditeur de texte posé sur le plan
    view/               transformation de vue, rendu de la grille et du plan
  domains/
    index.js            liste des domaines (ordre des onglets)
    architecture/       murs, portes, fenêtres, lignes : éléments et outils
    annotation/         texte libre, annotations fléchées, blocs de notes
  main.js               assemble le noyau, les domaines et l'interface
```

### Ajouter un domaine

1. Créer `src/domains/<domaine>/` avec :
   - ses **types d'éléments** (`registerElementType`) : validation, dessin
     SVG, distance pour la sélection, points d'accrochage, élément hôte ;
   - ses **outils** : libellé, touche, options (listes de longueurs,
     boutons), comportement au clic et aperçu ;
   - un `index.js` qui enregistre le tout et l'onglet (`registerDomain`).
2. L'importer dans `src/domains/index.js`.

Les touches de raccourci doivent être uniques : le registre refuse un
doublon au démarrage.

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
| M / P / F / L | Mur, Porte, Fenêtre, Ligne (onglet Architecture) |
| X / N / Q | Texte, Annotation fléchée, Notes (onglet Annotations) |
| G | Gomme (tous les onglets) |
| Maj (maintenue) | Segment horizontal ou vertical |
| Échap ou clic droit | Terminer la suite de segments |
| R | Inverser la charnière (outil Porte) ; pivoter (outil Texte) |
| Entrée / Maj+Entrée | Valider le texte / passer à la ligne (pendant la saisie) |
| Échap (pendant la saisie) | Annuler le texte |
| Ctrl+Z / Ctrl+Y | Annuler / Rétablir |
| Ctrl+O | Ouvrir un plan |
| Ctrl+S / Ctrl+Maj+S | Enregistrer / Enregistrer sous |

## Fichiers de plan

Les plans s'enregistrent dans des fichiers `.minicad` (du JSON lisible,
voir `src/core/io/planFile.js`). Dans Chrome et Edge, l'application garde
l'accès au fichier ouvert : Ctrl+S le réenregistre sans redemander où.
Dans les autres navigateurs, « Enregistrer » télécharge le fichier.

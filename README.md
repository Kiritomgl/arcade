# Arcade

Ma plateforme de jeux HTML, jouable sur PC et téléphone, installable comme une appli ou jouable depuis un navigateur.

## Contenu
- `index.html` : la page d'accueil (liste des jeux dans le tableau `JEUX`)
- `jeux/<nom>/index.html` : un dossier par jeu
- `manifest.webmanifest` + `icons/` : nom et icône de l'appli quand on l'installe
- `sw.js` : rend les jeux jouables hors connexion
- `vercel.json` : réglage pour que les mises à jour arrivent tout de suite
- `config.js` : adresse et clé publique du projet Supabase
- `arcade.js` : comptes, sauvegardes et classements (utilisé par l'accueil et les jeux)
- `supabase/schema.sql` : tables et règles de sécurité, à coller dans Supabase (SQL Editor)

## Ajouter un jeu
1. Crée `jeux/mon-jeu/index.html` (le jeu en un seul fichier HTML).
2. Dans `index.html`, ajoute une ligne au tableau `JEUX` (titre, dossier, description, icône, couleur).
3. Dans le jeu, ajoute un lien `<a href="../../index.html">Arcade</a>` pour revenir au menu.
4. Envoie les fichiers sur GitHub : Vercel met le site à jour tout seul.

## Utiliser les comptes dans un nouveau jeu
Dans le jeu, avant son script :
```html
<script src="../../config.js"></script>
<script src="../../arcade.js"></script>
```
Puis :
- `Arcade.submitScore("mon-jeu:niveau1", score)` à la fin d'une partie
- `Arcade.save("mon-jeu", donnees)` / `await Arcade.load("mon-jeu")` pour la sauvegarde
- dans `index.html`, ajoute `classements` à l'entrée du jeu pour afficher le bouton 🏆

# Gloups !

Petit jeu coopératif pour 1 à 4 joueurs, dès 8 ans, environ 10 minutes, jouable dans le navigateur
sur un seul écran partagé (pensé d'abord pour une tablette en paysage).

La station spatiale est envahie par les Gloups. L'équipage doit rapporter les pièces de la navette
au Hangar, puis s'enfuir. À chaque manche, on se répartit les cartes : **celle que personne ne prend,
ce sont les Gloups qui la jouent.**

- Jouer en ligne : https://mkowalsk.github.io/gloups/
- Jeu : `index.html` + `engine.js` (le moteur, sans affichage). Seule la police vient de Google Fonts.
  On ouvre `index.html` directement dans un navigateur. Les règles sont dans le bouton « Règles ».
- La partie en cours est gardée dans le navigateur (`localStorage`) et reprend après un rechargement.
- Pour jouer en local pendant le développement : `python3 tools/serve.py`, puis http://localhost:8766/. Ce serveur interdit le cache du navigateur, pour qu'on voie toujours la dernière version. Le moteur est chargé avec un numéro de version (`engine.js?v=…`) : à changer quand `engine.js` change.

## Équilibre

`tools/sim.js` fait jouer une équipe automatique (`tools/ai.js` : choix de la carte laissée,
puis répartition et coups gloutons, évalués après la résolution des Gloups).

```
node tools/sim.js <astronautes 2-4> <parties> [facile|normal|difficile|expert]
```

Taux de victoire de l'équipe automatique (rôles tirés au hasard). L'IA ne voit pas plus loin que le coup en cours : un adulte qui anticipe fait nettement mieux.

| | Facile | Normal | Difficile | Expert |
|---|---|---|---|---|
| 2 astronautes (400 parties) | 98 % | 88 % | 49 % | 36 % |
| 3 astronautes (150 parties) | – | – | – | 55 % |
| 4 astronautes (60 parties) | – | – | – | 57 % |

Le niveau Expert ajoute les portes fragiles, le décollage après le jeu des Gloups et des Gloups qui ne dorment jamais.

Une partie dure 7 à 8 manches en moyenne.

## Licence

© 2026 Matthieu Kowalski, tous droits réservés. Aucune réutilisation, modification ni redistribution
sans accord écrit préalable : voir [LICENSE](LICENSE).

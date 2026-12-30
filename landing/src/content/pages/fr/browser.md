---
page: browser
lang: fr
title: Cyclisme indoor dans le navigateur
description: Du vélo d'intérieur dans ton navigateur avec Chrome ou Edge, sans téléchargement. Connecte ton home-trainer en Bluetooth ou prends l'application Android.
faq:
  - q: Peut-on faire du vélo d'intérieur dans un navigateur web ?
    a: Oui. Ouvre OpenRadlr dans Chrome ou Edge sous Windows, macOS, Android ou ChromeOS, connecte ton home-trainer en Bluetooth et roule. Il n'y a rien à télécharger ni à installer.
  - q: Pourquoi cela ne marche-t-il pas dans Safari ou Firefox ?
    a: Pour se connecter à un home-trainer, il faut le Web Bluetooth, une fonction que Chrome et Edge proposent et que Safari et Firefox n'ont pas. Sans lui, la page ne peut pas atteindre ton home-trainer.
  - q: Cela fonctionne-t-il sur un iPhone ou un iPad ?
    a: Pas dans Safari. Le navigateur gratuit Bluefy ajoute le Web Bluetooth sur iOS ; ouvre donc OpenRadlr dedans. Il n'existe pas d'application OpenRadlr pour iOS.
  - q: Ai-je besoin d'un home-trainer pour essayer ?
    a: Non. Sans home-trainer, tu peux explorer les îles de la baie à pied, à vélo ou en bateau, ou rouler sur l'île principale avec les palettes du téléphone.
---

# Le vélo d'intérieur dans le navigateur

**Avec OpenRadlr, tu peux faire du vélo d'intérieur dans ton navigateur : ouvre la page dans Chrome ou Edge, connecte ton home-trainer en Bluetooth et roule.** Pas de téléchargement, pas d'installateur, pas de compte. Cela fonctionne sous Windows, macOS, Android et ChromeOS, et la page est le jeu complet : des îles en 3D avec d'autres cyclistes, des bots, des courses, des cours collectifs et des séances ERG. Sur un iPhone ou un iPad, il te faut le navigateur Bluefy, et sur Android tu peux utiliser à la place une application gratuite.

## Pourquoi seulement Chrome et Edge ?

Une page web ne peut dialoguer avec ton home-trainer que si le navigateur propose le **Web Bluetooth**, le standard qui permet à une page de se connecter à un appareil Bluetooth après que tu l'as choisi dans une liste. Chrome et Edge l'incluent. Safari et Firefox, non : OpenRadlr ne peut donc pas atteindre un home-trainer depuis eux. C'est une limite des navigateurs, pas du jeu.

Ce qui fonctionne où :

| Tu utilises | Navigateur | Ça marche |
| --- | --- | --- |
| Windows, macOS, ChromeOS | Chrome ou Edge | Oui |
| Android | Chrome ou Edge | Oui, ou utilise l'application |
| Android | Application Google Play | Oui, avec Bluetooth natif |
| iPhone, iPad | Navigateur Bluefy | Oui |
| iPhone, iPad | Safari, Chrome | Pas de Bluetooth |
| Tous | Firefox, Safari sur Mac | Pas de Bluetooth |

## Démarrer en deux minutes

1. Ouvre l'application dans Chrome ou Edge.
2. Saisis un nom. C'est toute l'inscription.
3. Appuie sur le bouton de connexion de ton home-trainer et choisis-le dans la liste du navigateur. Si rien n'apparaît, réveille le home-trainer en pédalant et ferme toute autre application qui y est connectée.
4. Choisis un parcours et roule.

Sans compte, ton profil avec poids, FTP et appareils reste dans le stockage de ton navigateur sur cet appareil. Plusieurs cyclistes peuvent partager un appareil. Un compte facultatif sauvegarde ton profil, ta progression et tes sorties et les synchronise avec tes autres appareils, la fréquence cardiaque seulement si tu l’autorises.

## Ce qu'ajoute l'application Android

L'application Android gratuite sur Google Play fait tourner le même jeu avec le **Bluetooth natif**. Cela signifie pas de sélecteur de navigateur et les mêmes fonctions. Choisis l'application si tu roules sur un téléphone ou une tablette, et le navigateur sur un ordinateur. Les deux se connectent au même serveur, donc les cyclistes de l'un et de l'autre se retrouvent sur les mêmes routes. Il n'y a pas d'application iOS ; le navigateur Bluefy est la solution sur un iPhone ou un iPad.

## Navigateur ou jeu pour ordinateur ?

Un jeu dans le navigateur a de vrais avantages pour le vélo d'intérieur :

- **Pas d'installation ni de mise à jour.** La page est toujours la dernière version. Pas de téléchargement de 1 Go avant ta première sortie.
- **N'importe quel ordinateur.** Un portable de travail, un Chromebook ou une tablette de rechange suffit, sans rien installer.
- **Ton propre serveur est facile.** Open source et un seul conteneur Docker : un club peut héberger son serveur et rouler ensemble.
- **Le téléphone comme second écran.** Associe ton téléphone comme cockpit à côté du home-trainer et dispose des tuiles pour la puissance, la fréquence cardiaque et les zones.

Les compromis sont réels aussi. Un jeu dans le navigateur ne peut pas égaler les graphismes d'un moteur natif sur un PC de jeu, et il dépend du Web Bluetooth, que seuls certains navigateurs prennent en charge. Sur un appareil peu puissant, OpenRadlr roule en 2D ou en vidéo enregistrée au lieu de construire le monde 3D complet.

## Essayer sans home-trainer

Choisis **Explorer les îles** sur l'écran de départ pour marcher, nager, prendre un vélo, un kayak ou le catamaran autour des îles de la baie. Tu croises les cyclistes sur leurs parcours, et ils te voient. Ou choisis **Palettes du téléphone** et tapote à gauche puis à droite pour rouler sur l'île principale avec ses cyclistes et ses bots ; ces sorties restent dans OpenRadlr, sans envoi vers Strava. Un capteur de puissance sur un home-trainer classique fonctionne aussi, sans contrôle de la résistance. Tu doutes que ton home-trainer convienne ? Consulte la [liste des home-trainers compatibles](/fr/home-trainers/). Tu compares avec Zwift et d'autres ? La page sur l'[alternative gratuite à Zwift](/fr/alternative-gratuite-a-zwift/) a le tableau.

## Tes sorties t'appartiennent

Chaque sortie garde sa courbe de puissance, sa fréquence cardiaque et son dénivelé. Envoie-la vers Strava comme sortie virtuelle avec carte, ou télécharge des fichiers .fit, .gpx et .tcx. Open source signifie que tu peux lire ce que fait la page et l'héberger toi-même.

## Sources

*Vérification en décembre 2026.*

- Web Bluetooth · [MDN](https://developer.mozilla.org/en-US/docs/Web/API/Web_Bluetooth_API) · [Compatibilité des navigateurs](https://caniuse.com/web-bluetooth)
- OpenRadlr · [Appareils compatibles](https://github.com/Lethonium/OpenRadlr/blob/main/docs/devices.md)

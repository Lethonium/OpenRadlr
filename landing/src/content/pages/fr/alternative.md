---
page: alternative
lang: fr
title: Alternative gratuite à Zwift, courses et ERG
description: OpenRadlr, alternative gratuite et open source à Zwift sur navigateur et Android. Prix, plateformes et ERG face à Zwift, MyWhoosh, ROUVY et Kinomap.
faq:
  - q: Existe-t-il une alternative totalement gratuite à Zwift ?
    a: OpenRadlr est gratuit, sans abonnement et sans fonction payante, et MyWhoosh se présente lui-même comme une application de cyclisme indoor gratuite. Les deux sont pourtant très différents. OpenRadlr est open source, fonctionne dans un navigateur et n'exige aucun compte ; MyWhoosh est une application à installer, sans code source public.
  - q: Puis-je utiliser mes séances Zwift dans OpenRadlr ?
    a: Oui. OpenRadlr importe les fichiers de séance .zwo et les déroule en mode ERG, où le home-trainer tient la puissance cible. La bibliothèque de séances de Zwift elle-même n'en fait pas partie, mais tout fichier .zwo que tu possèdes ou que tu exportes depuis un site de plans d'entraînement fonctionne.
  - q: Ma manette Zwift Click ou Play fonctionne-t-elle avec OpenRadlr ?
    a: Les manettes Zwift Click, Play et Ride peuvent changer de rapport et diriger dans OpenRadlr, et les manettes OpenBikeControl fonctionnent aussi. La Zwift Click v2 est vérifiée ici. Tu n'as pas besoin de compte Zwift pour cela.
  - q: Que n'a pas OpenRadlr que Zwift a ?
    a: Une communauté bien plus grande, beaucoup plus de mondes et d'événements, une application iOS et la prise en charge d'ANT+ FE-C. OpenRadlr, c'est une seule île, une petite communauté et, pour l'instant, uniquement du Bluetooth.
---

# Une alternative gratuite à Zwift

**OpenRadlr est une alternative gratuite à Zwift.** Il ne coûte rien, n'exige aucun compte et fonctionne dans Chrome ou Edge sur ton ordinateur ou dans une application Android. Tu connectes un home-trainer connecté en Bluetooth et tu roules sur une île en 3D avec d'autres cyclistes, des bots et des séances ERG. Il est aussi open source : tu peux héberger ton propre serveur. Cette page le compare honnêtement à Zwift, MyWhoosh, ROUVY et Kinomap, y compris ce qu'OpenRadlr ne sait pas faire.

*État en décembre 2026. Les prix et les fonctions changent ; les sources figurent dans le commentaire HTML de la page et sur le site de chaque produit.*

## La comparaison

| | OpenRadlr | Zwift | MyWhoosh | ROUVY | Kinomap |
| --- | --- | --- | --- | --- | --- |
| Prix | Gratuit | [19,99 $ ou 19,99 € par mois, 199,99 $ ou 199,99 € par an ; Zwift Plus 29,99 $ ou 29,99 € par mois](https://support.zwift.com/en_us/pricing-faq-HygeG0ybH7) | Présentée comme une application gratuite | 19,99 € par mois ou 179,99 € par an (formule Single) | 11,99 € par mois ou 89,99 € par an |
| Essai gratuit | Inutile | 14 jours sur les abonnements mensuels | Inutile | 7 jours | 14 jours, puis un mode gratuit limité |
| Plateformes | Chrome et Edge sous Windows, macOS, Android et ChromeOS ; application Android ; iPhone et iPad via le navigateur Bluefy | Mac, iOS, Windows, Android, Apple TV | iOS, Android, macOS, PC | Windows, Mac, iOS, Android, iPad, Apple TV | Applications iOS et Android ; un écran web sur les autres appareils |
| Fonctionne dans un navigateur | Oui | Non, application à installer | Non, application à installer | Non, application à installer | Non, application pour téléphone (un écran web ne fait que l'afficher sur un autre appareil) |
| Open source, auto-hébergeable | Oui, AGPL, un seul conteneur Docker | Pas de code source public | Pas de code source public | Pas de code source public | Pas de code source public |
| Compte obligatoire | Non (facultatif, pour la sauvegarde) | Oui | Oui (connexion) | Oui | Oui |
| Sorties en groupe et courses | Oui, des bots remplissent les routes calmes | Oui | Oui (clubs, événements, courses) | Oui | Sessions multijoueurs en direct |
| Séances ERG et import .zwo | Oui | Oui | Import de séances via son éditeur web | Oui (.zwo, .erg, .mrc) | — |
| Envoi vers Strava | Oui, plus téléchargement en .fit, .gpx et .tcx | Oui | Oui | Oui | Oui |

Un tiret signifie que nous n'avons pas pu vérifier la réponse sur le site du produit et que nous n'avons pas voulu deviner. « Application à installer » signifie que le site du produit liste des applications pour chaque plateforme et aucun moyen de rouler dans un navigateur.

## Ce qu'OpenRadlr fait autrement

**Pas d'abonnement, pas de compte.** Ouvre la page, saisis un nom, connecte le home-trainer, roule. Ton profil avec poids, FTP et appareils reste sur ton appareil. Un compte est facultatif et ne sert qu'à sauvegarder ta progression. Zwift et ROUVY demandent un abonnement payant, et Kinomap un compte.

**Open source et auto-hébergement.** Le serveur est écrit en Rust, le client en JavaScript simple, et un seul conteneur Docker fait tourner l'ensemble. Un club ou une école peut héberger son propre serveur sur un petit VPS ou à la maison. Aucun des autres ne peut être hébergé par toi.

**Un navigateur suffit.** Il n'y a rien à installer sous Windows, macOS, sur les Chromebooks ou sur Android avec Chrome ou Edge, car ces navigateurs peuvent dialoguer avec ton home-trainer grâce au Web Bluetooth. La [page sur le navigateur](/fr/dans-le-navigateur/) l'explique en détail. Android dispose aussi d'une application gratuite avec Bluetooth natif, et sur un iPhone ou un iPad, le navigateur Bluefy fait l'affaire.

**Des bots pour animer les routes.** Des bots roulent avec toi quand peu de monde est en ligne, toujours signalés comme bots, et ils laissent de la place quand des cyclistes arrivent. Tu n'es jamais seul sur l'île, même à 6 h du matin.

**Séances, changements de rapport et manettes.** Les séances ERG déroulent les séances intégrées ou tes propres fichiers .zwo. Le changement de rapport virtuel passe par le standard FTMS : un montage à une seule vitesse comme le Zwift Cog obtient donc des rapports. Les manettes Zwift Click, Play et Ride et les appareils OpenBikeControl changent de rapport et dirigent.

## Là où les autres sont meilleurs

Être honnête compte plus que gagner un tableau.

- **Taille.** Zwift a de loin la plus grande communauté, avec des événements, des courses et des plans d'entraînement structurés à toute heure. OpenRadlr a une île et une petite communauté.
- **Plateformes.** Il n'existe pas d'application iOS, et sur iPhone et iPad il te faut le navigateur Bluefy. Zwift, MyWhoosh et ROUVY ont tous des applications iOS, et Zwift et ROUVY ont des applications Apple TV.
- **ANT+.** OpenRadlr se connecte uniquement en Bluetooth. Un home-trainer qui n'offre qu'ANT+ FE-C ne fonctionne pas encore ; ANT+ est prévu.
- **Contenu.** ROUVY propose de vraies vidéos de vraies routes, et Kinomap est construit autour de parcours vidéo. OpenRadlr est un monde de jeu.
- **Finition et audience.** Les applications plus grandes ont des ligues de course professionnelles, une grande bibliothèque de plans d'entraînement et des années de perfectionnement.

## Passer de Zwift à OpenRadlr

1. **Vérifie le home-trainer.** Tout home-trainer avec Bluetooth FTMS ou Cycling Power fonctionne ; la [liste des home-trainers](/fr/home-trainers/) montre comment le savoir. Si ton home-trainer ne parle qu'ANT+ FE-C, il ne se connectera pas encore.
2. **Ferme Zwift.** Un home-trainer n'accepte qu'une seule connexion Bluetooth de contrôle : quitte donc Zwift avant de te connecter dans OpenRadlr. Une autre application encore connectée au home-trainer est une cause fréquente du message « connecté mais 0 W ».
3. **Reprends tes séances.** Exporte tes séances en fichiers .zwo et importe-les dans OpenRadlr ; elles se déroulent en mode ERG.
4. **Reprends ta manette.** Une manette Zwift Click, Play ou Ride s'associe via *Manette*, change de rapport, de voie et pilote les menus. Un Zwift Cog fonctionne toujours, puisque OpenRadlr gère les rapports par logiciel via FTMS.
5. **Garde ton lien Strava.** Connecte Strava une fois, puis envoie toi-même chaque sortie vers Strava à la fin, comme sortie virtuelle avec carte.

Ton niveau Zwift, tes XP et tes déblocages restent dans Zwift. OpenRadlr repart d'un profil neuf où tu saisis ton poids et ta FTP, et le studio de spinning et les objectifs ERG suivent cette FTP.

## À quoi ressemble une première sortie

Tu ouvres la page dans Chrome ou Edge, tu saisis un nom et tu connectes le home-trainer. Tu choisis un parcours : il y a des routes dans les vallées, le long d'une côte rocheuse et par-dessus un col. D'autres cyclistes et des bots sont déjà sur l'île ; tu peux donc te mettre dans une roue pour économiser des watts, ou rejoindre une course pendant son compte à rebours. Toutes les demi-heures, un cours du studio de spinning démarre si tu préfères suivre les blocs d'un coach. Ensuite, tu vois ta courbe de puissance, ta fréquence cardiaque et ton dénivelé, et tu peux envoyer la sortie vers Strava ou télécharger le fichier.

## Laquelle choisir ?

Si tu veux une énorme communauté et un entraînement structuré par des plans, Zwift est la référence et coûte en conséquence. Si tu veux une application gratuite à installer et une grande scène de course, MyWhoosh mérite un coup d'œil. Si les parcours vidéo de routes réelles comptent avant tout, ROUVY ou Kinomap conviennent mieux. Si tu veux du gratuit, sans compte, dans le navigateur, open source, ou ton propre serveur, essaie OpenRadlr. Rien ne t'empêche d'en utiliser plusieurs.

Pour un panorama encore plus large, l'annuaire [Smart Trainer Apps](https://smarttrainerapps.com/) compare environ 150 applications côte à côte.

Tu doutes que ton home-trainer fonctionne ? Lis quels [home-trainers sont compatibles](/fr/home-trainers/).

<!-- Sources, checked December 2026:
Zwift: https://support.zwift.com/en_us/pricing-faq-HygeG0ybH7 (prices, 14-day trial), https://www.zwift.com/pricing (platforms), https://support.zwift.com/en_us/custom-workouts-ryGOTVEPs (.zwo import), https://support.zwift.com/en_us/zwift-and-third-party-platforms-SypU0LdVr (Strava), https://support.zwift.com/en_us/cycling-activities-ryXAjrqYo (group rides, races)
MyWhoosh: https://www.mywhoosh.com/ (free app title, platforms, clubs, races, workout import), https://mywhoosh.com/docs/partner-connections/ and https://mywhoosh.com/docs/how-do-i-view-my-past-rides-on-mywhoosh/ (log-in, third-party connections; Strava not named there), https://www.giga.de/tech/mywhoosh-mit-strava-verbinden-so-geht-ihr-vor--01KJ5M9VPFVFWTNX38HPBB8NAT (Strava "Connect" button in the integrations list)
ROUVY: https://rouvy.com/pricing (prices, 7-day trial, platforms, account), https://support.rouvy.com/hc/en-us/articles/33398875835921-Workouts-in-ROUVY (.mrc/.erg/.zwo import), https://rouvy.com/strava, https://rouvy.com/goal/ride-indoor-together (group rides, races)
Kinomap: https://support.kinomap.com/hc/en-us/articles/115000932446-How-to-choose-your-Kinomap-subscription (plans, 14-day trial), https://www.kinomap.com/en-us/get-started, https://support.kinomap.com/hc/en-us/articles/360020422492-What-are-the-requirements-to-run-the-app-smoothly (platforms), https://support.kinomap.com/hc/en-us/articles/360001052646-Share-Your-Performance-with-the-World (Strava export), https://support.kinomap.com/hc/en-us/articles/16178254412948-How-do-I-create-a-Kinomap-account (account)
OpenRadlr: docs/devices.md, docs/app.md, README.md in the repository.
Smart Trainer Apps: https://smarttrainerapps.com/
-->

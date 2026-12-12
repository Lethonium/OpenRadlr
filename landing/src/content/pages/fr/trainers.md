---
page: trainers
lang: fr
title: Home-trainer compatible, comment le connecter
description: Quel home-trainer marche avec OpenRadlr ? Tous ceux en Bluetooth FTMS ou Cycling Power. Conseils Wahoo, Tacx, Elite, Saris, Wattbike, JetBlack, Van Rysel.
faq:
  - q: Mon home-trainer connecté fonctionne-t-il avec OpenRadlr ?
    a: S'il se connecte en Bluetooth et propose FTMS (Fitness Machine Service) ou Cycling Power, oui. La plupart des home-trainers vendus ces dernières années le font. Un home-trainer qui ne parle qu'ANT+ FE-C, ou seulement un protocole propriétaire, ne fonctionne pas encore.
  - q: OpenRadlr fonctionne-t-il avec les home-trainers ANT+ ?
    a: Pas encore. ANT+ FE-C est prévu pour les applications natives. Beaucoup de home-trainers ANT+ offrent aussi le Bluetooth FTMS, et ceux-là fonctionnent.
  - q: Quels home-trainers avez-vous testés ?
    a: Le Wahoo KICKR Core et le Van Rysel D500, ainsi que la manette Zwift Click v2. Tout le reste de cette page repose sur ce que les fabricants déclarent eux-mêmes à propos de FTMS, pas sur nos propres tests. Dis-nous ce qui marche chez toi.
  - q: Puis-je utiliser un capteur de puissance sur un home-trainer classique ?
    a: Oui. Un capteur de puissance Bluetooth affiche ta puissance et pilote le jeu, mais sans contrôle de la résistance, un home-trainer classique ne peut ni suivre la pente de la route ni tenir des objectifs ERG.
---

# Home-trainers compatibles

**OpenRadlr fonctionne avec tout home-trainer connecté qui passe par le Bluetooth et propose FTMS ou Cycling Power.** FTMS est le Fitness Machine Service, le standard ouvert que la plupart des home-trainers vendus ces dernières années utilisent pour la puissance, la cadence et le contrôle de la résistance. Cycling Power est le standard plus ancien qu'utilisent les capteurs de puissance et certains home-trainers. Si la fiche technique de ton home-trainer mentionne « Bluetooth FTMS », il devrait fonctionner. Nous avons testé un Wahoo KICKR Core et un Van Rysel D500 ; les autres marques ci-dessous reposent sur ce que disent les fabricants.

## Comment savoir si ton home-trainer fonctionne

1. **Cherche Bluetooth FTMS ou Bluetooth Cycling Power** dans la fiche technique ou le manuel. Des mots marketing comme « connecté », « interactif » ou « compatible Zwift » ne t'apprennent rien ; le nom du protocole, si.
2. **ANT+ FE-C seul ne suffit pas.** OpenRadlr ne parle que Bluetooth pour l'instant (ANT+ est prévu). La plupart des home-trainers qui offrent ANT+ FE-C offrent aussi le Bluetooth FTMS.
3. **Vérifie sur l'écran de départ.** Connecte le home-trainer dans OpenRadlr. Si l'écran de configuration affiche la puissance et la cadence en direct, il fonctionne. Le *Diagnostic des appareils* liste les services trouvés, et *Copier le rapport* met tout dans le presse-papiers pour un signalement de bug.

Il te faut Chrome ou Edge sous Windows, macOS, Android ou ChromeOS, l'application Android gratuite, ou le navigateur Bluefy sur un iPhone ou un iPad. Safari ne peut pas dialoguer avec des appareils Bluetooth. Plus de détails dans [le cyclisme indoor dans le navigateur](/fr/dans-le-navigateur/).

## Marque par marque

Le tableau indique ce que chaque fabricant publie sur le Bluetooth FTMS. « Testé » signifie que nous l'avons nous-mêmes fait tourner dans OpenRadlr ; rien d'autre n'est marqué testé.

| Marque | Ce que dit le fabricant | Testé | Conseil de connexion |
| --- | --- | --- | --- |
| Wahoo (KICKR, CORE, BIKE) | [La page de Wahoo sur le cyclisme indoor](https://www.wahoofitness.com/devices/indoor-cycling/view-all) indique que les KICKR actuels parlent ANT+ FE-C et Bluetooth FTMS. Les anciens ont reçu FTMS par firmware : les notes de version de Wahoo le mentionnent pour le KICKR 2018 (v4), le 2020 (v5) et le CORE, à partir de juin 2021 ; les KICKR d'origine jusqu'à la v3 n'ont pas d'entrée FTMS dans les notes que nous avons trouvées. | KICKR Core | Mets d'abord le firmware à jour dans l'application Wahoo, puis ferme-la ainsi que Zwift. Les home-trainers Wahoo récents acceptent plusieurs connexions Bluetooth, mais deux applications qui envoient toutes deux des commandes de résistance se contrarient. |
| Tacx (Garmin) | [La page développeur Tacx de Garmin](https://developer.garmin.com/tacx-trainer/overview) documente le contrôle FTMS et Cycling Power pour les Tacx actuels, avec un tableau par modèle et des notes de firmware. Les modèles plus anciens (Flow, Vortex, Bushido, le NEO d'origine) n'ont peut-être pas de Bluetooth FTMS : vérifie ton modèle sur cette page. | Non | Consulte les notes de firmware du modèle sur cette page, mets-le à jour avec les applications Tacx de Garmin et ferme l'application Tacx Training avant de te connecter. |
| Elite (Suito, Direto, Rivo, Justo) | Une réponse du forum Elite indique que ses home-trainers interactifs utilisent ANT+ FE-C et Bluetooth FTMS ; la [fiche technique du Rivo](https://api.elite-it.com/assets/documents/Schede-tecniche/RIVO-2025_EN.pdf) mentionne FTMS (après une mise à jour du firmware). | Non | Associe-le dans l'application, pas dans les réglages Bluetooth de ton téléphone. Garde le firmware à jour avec My E-Training et éloigne les autres appareils Bluetooth pendant l'étalonnage. |
| Saris (H3, H3 Plus, MP1) | [La page du H3 chez Saris](https://saris.com/products/h3-direct-drive-smart-trainer) indique que le H3 se connecte en ANT+ FE-C et Bluetooth FTMS à la fois. Nous n'avons trouvé aucune mention de FTMS pour le MP1. | Non | Saris indique que le H3 reçoit ses mises à jour de firmware par liaison radio depuis un appareil Bluetooth : fais la mise à jour avant ta première sortie et ferme les autres applications qui pourraient retenir le home-trainer. |
| Wattbike (Atom, AtomX) | Wattbike indique que l'Atom fonctionne avec toute application ANT+ FE-C ou Bluetooth FTMS. Le [guide des applications tierces](https://support.wattbike.com/en-GB/how-to-use-third-party-apps-with-your-wattbike-atomx-2477627) couvre l'AtomX. | Non | Sélectionne l'identifiant affiché sur l'écran tactile du vélo. Wattbike prévient que l'application qui se connecte en dernier contrôle le vélo : ferme donc d'abord l'application Hub. |
| JetBlack (Victory, Volt) | La [page d'assistance du Victory](https://support.jetblackcycling.com/how-do-i-connect-my-victory-smart-trainer-to-blue-tooth-apps-and-wifi) chez JetBlack décrit l'association Bluetooth ; elle ne cite pas FTMS, mais des tests indépendants signalent FTMS sur le Victory. Nous n'avons pas vérifié le Volt. | Non | Ferme complètement l'application JetBlack Trainer avant de connecter autre chose. Utilise le Bluetooth, pas le Wi-Fi, pour OpenRadlr. |
| Van Rysel (D500, D100) | Les fiches produit de Decathlon donnent au D500 le Bluetooth FTMS et ANT+. | D500 | [Decathlon recommande](https://support.decathlon.co.uk/van-rysel-d500-d900) l'application OneLap Fit pour la configuration et les mises à jour ; ferme-la avant de rouler. |
| Autres | Cherche « Bluetooth FTMS » ou « Bluetooth Cycling Power » sur la fiche technique. | – | Mets le firmware à jour et ferme toute autre application qui pourrait retenir le home-trainer. |

## Pourquoi « ferme l'autre application » vient en premier

Un home-trainer n'accepte qu'une seule connexion Bluetooth qui le contrôle. Si Zwift, l'application du fabricant sur ton téléphone ou un compteur de vélo y est encore connecté, OpenRadlr peut se connecter sans recevoir aucune donnée. Le symptôme habituel est « connecté mais 0 W ». Ferme l'autre application, attends quelques secondes et reconnecte-toi. Certains home-trainers autorisent une seconde connexion en lecture seule ; c'est pourquoi l'application de la marque peut souvent rester ouverte en mode passif, mais dans le doute, ferme-la.

Si la puissance reste à zéro : regarde la LED ou l'écran du home-trainer pour voir s'il se croit connecté, éteins-le puis rallume-le, et ouvre le *Diagnostic des appareils* pour voir quels services ont été trouvés. Certains home-trainers ne signalent la puissance que via Cycling Power, ce qu'OpenRadlr gère.

## Manettes, fréquence cardiaque et capteurs de puissance

- **Manettes.** Les manettes Zwift Click, Play et Ride et les appareils OpenBikeControl changent de rapport, de voie et pilotent les menus. La Zwift Click v2 est vérifiée ; Play et Click v1 ne sont pas testées. Associe-les avec *Manette*.
- **Fréquence cardiaque.** Toute ceinture cardiaque Bluetooth fonctionne, et ses données restent sur ton appareil. Beaucoup de home-trainers peuvent aussi relayer la fréquence cardiaque.
- **Un capteur de puissance sur un home-trainer classique.** Un capteur de puissance Bluetooth sur ton vélo te permet de jouer avec un home-trainer non connecté. Tu as ta puissance, mais pas de contrôle de la résistance : le home-trainer ne peut donc ni suivre les pentes ni tenir des objectifs ERG.
- **Pas de home-trainer du tout ?** L'écran de départ propose un home-trainer simulé : règle ta puissance avec les touches fléchées et essaie l'île.

## Des rapports sans dérailleur

Le Zwift Cog est un pignon passif. Le changement de rapport virtuel d'OpenRadlr passe par le standard FTMS : il modifie la résistance que le home-trainer applique, si bien qu'un montage à une seule vitesse obtient 24 rapports sur tout home-trainer FTMS en mode simulation. Tu saisis ton vrai rapport une fois sur l'écran de configuration.

Ton home-trainer fonctionne-t-il, ou non ? [Ouvre un ticket sur GitHub](https://github.com/Lethonium/OpenRadlr/issues) avec le texte de *Copier le rapport* et nous l'ajouterons à la liste. Si tu compares des applications avant d'acheter, consulte la page sur l'[alternative gratuite à Zwift](/fr/alternative-gratuite-a-zwift/).

<!-- Sources, checked December 2026:
Wahoo: https://www.wahoofitness.com/devices/indoor-cycling/view-all, https://support.wahoofitness.com/hc/en-us/articles/360000456959-KICKR-CORE-smart-trainer-Information-and-FAQ, https://support.wahoofitness.com/hc/en-us/articles/360014828799 (multi-connection note), https://support.wahoofitness.com/hc/en-us/articles/360016826680-KICKR-v5-2020-Firmware-Release-Notes, .../360000219840-KICKR-v4-2018-Firmware-Release-Notes, .../360000217839-KICKR-CORE-Firmware-Release-Notes (FTMS added June 2021)
Tacx/Garmin: https://developer.garmin.com/tacx-trainer/overview, Elite: http://forum.elite-it.com/ (official forum), https://api.elite-it.com/assets/documents/Schede-tecniche/RIVO-2025_EN.pdf, https://www.elite-it.com/en/home-trainers/smart-trainers/rivo-with-zwift-cog-and-click
Saris: https://saris.com/products/h3-direct-drive-smart-trainer
Wattbike: https://wattbike.com/pages/wattbike-faq, https://support.wattbike.com/en-GB/how-to-use-third-party-apps-with-your-wattbike-atomx-2477627
JetBlack: https://support.jetblackcycling.com/how-do-i-connect-my-victory-smart-trainer-to-blue-tooth-apps-and-wifi, https://dcrainmaker.com/2024/11/jetblack-victory-trainer-review.html
Van Rysel: https://www.decathlon.ie/p/338361-216473-interactive-turbo-trainer-d500.html, https://support.decathlon.co.uk/van-rysel-d500-d900
OpenRadlr: docs/devices.md in the repository.
-->

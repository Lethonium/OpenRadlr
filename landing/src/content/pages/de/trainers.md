---
page: trainers
lang: de
title: "Kompatible Smart Trainer: so verbindest du"
description: Welche Smart Trainer laufen mit OpenRadlr? Alle mit Bluetooth FTMS oder Cycling Power. Tipps zu Wahoo, Tacx, Elite, Saris, Wattbike, JetBlack, Van Rysel.
faq:
  - q: Funktioniert mein Smart Trainer mit OpenRadlr?
    a: Wenn er sich über Bluetooth verbindet und FTMS (Fitness Machine Service) oder Cycling Power anbietet, ja. Die meisten Trainer der letzten Jahre tun das. Ein Trainer, der nur ANT+ FE-C oder nur ein eigenes Protokoll spricht, funktioniert noch nicht.
  - q: Funktioniert OpenRadlr mit ANT+-Trainern?
    a: Noch nicht. ANT+ FE-C ist für die nativen Apps geplant. Viele ANT+-Trainer bieten auch Bluetooth FTMS, und die funktionieren.
  - q: Welche Trainer habt ihr getestet?
    a: Den Wahoo KICKR Core und den Van Rysel D500 sowie den Zwift Click v2 Controller. Alles andere auf dieser Seite beruht auf den eigenen Angaben der Hersteller zu FTMS, nicht auf eigenen Tests. Sag uns, was bei dir funktioniert.
  - q: Kann ich einen Leistungsmesser an einem klassischen Trainer nutzen?
    a: Ja. Ein Bluetooth-Leistungsmesser zeigt deine Leistung an und steuert das Spiel, aber ohne Widerstandssteuerung kann ein klassischer Trainer weder dem Gefälle der Straße folgen noch ERG-Ziele halten.
---

# Kompatible Smart Trainer

**OpenRadlr funktioniert mit jedem Smart Trainer (Rolle), der sich über Bluetooth verbindet und FTMS oder Cycling Power anbietet.** FTMS ist der Fitness Machine Service, der offene Standard, den die meisten Trainer der letzten Jahre für Leistung, Trittfrequenz und Widerstandssteuerung nutzen. Cycling Power ist der ältere Standard, den Leistungsmesser und manche Trainer verwenden. Wenn in den technischen Daten deines Trainers „Bluetooth FTMS“ steht, sollte er funktionieren. Getestet haben wir einen Wahoo KICKR Core und einen Van Rysel D500; die anderen Marken unten beruhen auf den Angaben der Hersteller.

## So erkennst du, ob dein Trainer funktioniert

1. **Suche nach Bluetooth FTMS oder Bluetooth Cycling Power** in den technischen Daten oder der Anleitung. Werbewörter wie „smart“, „interaktiv“ oder „Zwift-kompatibel“ sagen nichts; der Name des Protokolls schon.
2. **ANT+ FE-C allein reicht nicht.** OpenRadlr spricht vorerst nur Bluetooth (ANT+ ist geplant). Die meisten Trainer mit ANT+ FE-C bieten auch Bluetooth FTMS.
3. **Prüf es auf dem Startbildschirm.** Verbinde den Trainer in OpenRadlr. Zeigt der Einrichtungsbildschirm live Leistung und Trittfrequenz, funktioniert er. Die *Gerätediagnose* listet die gefundenen Dienste auf, und mit *Bericht kopieren* landet alles für einen Fehlerbericht in der Zwischenablage.

Du brauchst Chrome oder Edge unter Windows, macOS, Android oder ChromeOS, die kostenlose Android-App oder den Bluefy-Browser auf dem iPhone oder iPad. Safari kann nicht mit Bluetooth-Geräten sprechen. Mehr dazu unter [Indoor Cycling im Browser](/de/im-browser/).

## Marke für Marke

Die Tabelle nennt, was jeder Hersteller zu Bluetooth FTMS veröffentlicht. „Getestet“ heißt, dass wir den Trainer selbst in OpenRadlr gefahren sind; nichts anderes ist als getestet markiert.

| Marke | Was der Hersteller sagt | Getestet | Tipp zur Verbindung |
| --- | --- | --- | --- |
| Wahoo (KICKR, CORE, BIKE) | [Wahoos Seite zum Indoor Cycling](https://www.wahoofitness.com/devices/indoor-cycling/view-all) sagt, aktuelle KICKR-Modelle sprechen ANT+ FE-C und Bluetooth FTMS. Ältere Geräte bekamen FTMS per Firmware: Wahoos Release Notes nennen es für den KICKR 2018 (v4), den 2020 (v5) und den CORE, ab Juni 2021; für die ursprünglichen KICKR bis v3 fanden wir in den Notes keinen FTMS-Eintrag. | KICKR Core | Aktualisiere zuerst die Firmware in der Wahoo-App, schließe sie dann und Zwift. Neuere Wahoo-Trainer erlauben mehrere Bluetooth-Verbindungen, aber zwei Apps, die beide Widerstandsbefehle senden, arbeiten gegeneinander. |
| Tacx (Garmin) | [Garmins Tacx-Entwicklerseite](https://developer.garmin.com/tacx-trainer/overview) dokumentiert FTMS-Steuerung und Cycling Power für aktuelle Tacx-Trainer, mit einer Tabelle je Modell und Firmware-Hinweisen. Ältere Modelle (Flow, Vortex, Bushido, das ursprüngliche NEO) haben womöglich kein Bluetooth FTMS, prüf also dort dein Modell. | Nein | Sieh in den Firmware-Hinweisen deines Modells auf dieser Seite nach, aktualisiere es mit Garmins Tacx-Apps und schließe die Tacx Training App, bevor du dich verbindest. |
| Elite (Suito, Direto, Rivo, Justo) | Laut einer Antwort im Elite-Forum nutzen die interaktiven Trainer ANT+ FE-C und Bluetooth FTMS; das [Datenblatt des Rivo](https://api.elite-it.com/assets/documents/Schede-tecniche/RIVO-2025_EN.pdf) nennt FTMS (nach einem Firmware-Update). | Nein | Koppel in der App, nicht in den Bluetooth-Einstellungen deines Handys. Halte die Firmware mit My E-Training aktuell und halte andere Bluetooth-Geräte bei der Kalibrierung fern. |
| Saris (H3, H3 Plus, MP1) | [Saris’ H3-Seite](https://saris.com/products/h3-direct-drive-smart-trainer) sagt, der H3 verbindet sich mit ANT+ FE-C und Bluetooth FTMS gleichzeitig. Für den MP1 fanden wir keine FTMS-Angabe. | Nein | Laut Saris bekommt der H3 Firmware-Updates drahtlos von einem Bluetooth-Gerät: Führ das Update vor deiner ersten Fahrt aus und schließe andere Apps, die den Trainer belegen könnten. |
| Wattbike (Atom, AtomX) | Wattbike sagt, der Atom funktioniere mit jeder App für ANT+ FE-C oder Bluetooth FTMS. Die [Anleitung für Apps von Drittanbietern](https://support.wattbike.com/en-GB/how-to-use-third-party-apps-with-your-wattbike-atomx-2477627) behandelt den AtomX. | Nein | Wähl die ID, die auf dem Touchscreen des Bikes steht. Wattbike warnt, dass die App, die sich zuletzt verbindet, das Bike steuert; schließe also zuerst die Hub-App. |
| JetBlack (Victory, Volt) | JetBlacks [Support-Seite zum Victory](https://support.jetblackcycling.com/how-do-i-connect-my-victory-smart-trainer-to-blue-tooth-apps-and-wifi) beschreibt das Bluetooth-Koppeln, nennt FTMS aber nicht; unabhängige Tests berichten jedoch FTMS beim Victory. Den Volt haben wir nicht geprüft. | Nein | Schließe die JetBlack Trainer App vollständig, bevor du etwas anderes verbindest. Nutze für OpenRadlr Bluetooth, nicht WLAN. |
| Van Rysel (D500, D100) | Decathlons Produktangaben nennen für den D500 Bluetooth FTMS und ANT+. | D500 | [Decathlon empfiehlt](https://support.decathlon.co.uk/van-rysel-d500-d900) die App OneLap Fit für Einrichtung und Updates; schließe sie vor der Fahrt. |
| Andere | Such im Datenblatt nach „Bluetooth FTMS“ oder „Bluetooth Cycling Power“. | – | Aktualisiere die Firmware und schließe jede andere App, die den Trainer belegen könnte. |

## Warum „die andere App schließen“ an erster Stelle steht

Ein Trainer nimmt nur eine Bluetooth-Verbindung an, die ihn steuert. Ist Zwift, die Handy-App des Herstellers oder ein Fahrradcomputer noch verbunden, verbindet sich OpenRadlr womöglich, bekommt aber keine Daten. Das typische Anzeichen ist „verbunden, aber 0 W“. Schließ die andere App, warte ein paar Sekunden und verbinde dich neu. Manche Trainer erlauben eine zweite Verbindung, die nur Daten liest; deshalb kann die App der Marke meist in einem passiven Modus offen bleiben, aber im Zweifel schließ sie.

Wenn die Leistung weiter null anzeigt: Sieh an der LED oder dem Display des Trainers nach, ob er sich verbunden glaubt, trenne den Trainer kurz vom Strom und öffne die *Gerätediagnose*, um zu sehen, welche Dienste gefunden wurden. Manche Trainer melden die Leistung nur über Cycling Power, was OpenRadlr unterstützt.

## Controller, Puls und Leistungsmesser

- **Controller.** Zwift Click, Play und Ride Controller sowie OpenBikeControl-Geräte schalten Gänge, wechseln die Spur und bedienen Menüs. Der Zwift Click v2 ist geprüft; Play und Click v1 sind ungetestet. Koppel sie mit *Controller*.
- **Puls.** Jeder Bluetooth-Brustgurt funktioniert, und seine Daten bleiben auf deinem Gerät. Viele Trainer können den Puls auch weiterleiten.
- **Ein Leistungsmesser an einem klassischen Trainer.** Mit einem Bluetooth-Leistungsmesser an deinem Rad kannst du das Spiel mit einem einfachen Trainer fahren. Du bekommst deine Leistung, aber keine Widerstandssteuerung, der Trainer kann also weder Steigungen folgen noch ERG-Ziele halten.
- **Gar kein Trainer?** Der Startbildschirm hat eine simulierte Rolle: Stell deine Leistung mit den Pfeiltasten ein und probier die Insel aus.

## Gänge ohne Schaltung

Das Zwift Cog ist ein passives Ritzel. Das virtuelle Schalten von OpenRadlr läuft über den Standard FTMS: Es ändert den Widerstand, den der Trainer aufbringt, sodass ein Single-Speed-Aufbau auf jedem FTMS-Trainer im Simulationsmodus 24 Gänge bekommt. Deinen echten Gang gibst du einmal auf dem Einrichtungsbildschirm ein.

Funktioniert dein Trainer, oder nicht? [Eröffne ein Issue auf GitHub](https://github.com/Lethonium/OpenRadlr/issues) mit dem Text aus *Bericht kopieren*, und wir nehmen ihn in die Liste auf. Wenn du Apps vor dem Kauf vergleichst, schau dir die Seite zur [kostenlosen Zwift Alternative](/de/kostenlose-zwift-alternative/) an.

<!-- Sources, checked December 2026:
Wahoo: https://www.wahoofitness.com/devices/indoor-cycling/view-all, https://support.wahoofitness.com/hc/en-us/articles/360000456959-KICKR-CORE-smart-trainer-Information-and-FAQ, https://support.wahoofitness.com/hc/en-us/articles/360014828799 (multi-connection note), https://support.wahoofitness.com/hc/en-us/articles/360016826680-KICKR-v5-2020-Firmware-Release-Notes, .../360000219840-KICKR-v4-2018-Firmware-Release-Notes, .../360000217839-KICKR-CORE-Firmware-Release-Notes (FTMS added June 2021)
Tacx/Garmin: https://developer.garmin.com/tacx-trainer/overview, Elite: http://forum.elite-it.com/ (official forum), https://api.elite-it.com/assets/documents/Schede-tecniche/RIVO-2025_EN.pdf, https://www.elite-it.com/en/home-trainers/smart-trainers/rivo-with-zwift-cog-and-click
Saris: https://saris.com/products/h3-direct-drive-smart-trainer
Wattbike: https://wattbike.com/pages/wattbike-faq, https://support.wattbike.com/en-GB/how-to-use-third-party-apps-with-your-wattbike-atomx-2477627
JetBlack: https://support.jetblackcycling.com/how-do-i-connect-my-victory-smart-trainer-to-blue-tooth-apps-and-wifi, https://dcrainmaker.com/2024/11/jetblack-victory-trainer-review.html
Van Rysel: https://www.decathlon.ie/p/338361-216473-interactive-turbo-trainer-d500.html, https://support.decathlon.co.uk/van-rysel-d500-d900
OpenRadlr: docs/devices.md in the repository.
-->

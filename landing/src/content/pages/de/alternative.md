---
page: alternative
lang: de
title: Kostenlose Zwift Alternative mit Rennen und ERG
description: OpenRadlr, die kostenlose Open-Source-Alternative zu Zwift für Browser und Android. Preis, Plattformen und ERG im Vergleich mit MyWhoosh, ROUVY, Kinomap.
faq:
  - q: Gibt es eine komplett kostenlose Alternative zu Zwift?
    a: OpenRadlr ist kostenlos, ohne Abo und ohne gesperrte Funktionen, und MyWhoosh bezeichnet sich selbst als kostenlose Indoor-Cycling-App. Beide unterscheiden sich aber stark. OpenRadlr ist Open Source, läuft im Browser und braucht kein Konto; MyWhoosh ist eine installierte App ohne öffentlichen Quellcode.
  - q: Kann ich meine Zwift-Workouts in OpenRadlr nutzen?
    a: Ja. OpenRadlr importiert .zwo-, .erg- und .mrc-Workoutdateien und fährt sie im ERG-Modus, in dem der Trainer die Zielwatt hält. Die Workout-Bibliothek von Zwift selbst gehört nicht dazu, aber jede .zwo-Datei, die du hast oder von einer Trainingsplan-Seite exportierst, funktioniert.
  - q: Funktioniert mein Zwift Click oder Play Controller mit OpenRadlr?
    a: Zwift Click, Play und Ride Controller können in OpenRadlr schalten und lenken, und auch OpenBikeControl-Controller funktionieren. Der Zwift Click v2 ist hier geprüft. Ein Zwift-Konto brauchst du dafür nicht.
  - q: Was hat Zwift, das OpenRadlr nicht hat?
    a: Eine viel größere Community, deutlich mehr Welten und Events, eine iOS-App und Unterstützung für ANT+ FE-C. OpenRadlr sind zwei Welten, eine kleine Community und vorerst nur Bluetooth.
---

# Eine kostenlose Zwift Alternative

**OpenRadlr ist eine kostenlose Alternative zu Zwift.** Es kostet nichts, braucht kein Konto und läuft in Chrome oder Edge auf deinem Computer oder als Android-App. Du verbindest einen Bluetooth-Smart-Trainer und fährst über 3D-Inseln mit anderen Fahrern, Bots und ERG-Workouts. Es ist außerdem Open Source, du kannst also einen eigenen Server betreiben. Diese Seite vergleicht es ehrlich mit Zwift, MyWhoosh, ROUVY und Kinomap, auch mit dem, was OpenRadlr nicht kann.

*Geprüft am 30. Dezember 2026. Preise und Funktionen können sich ändern. [Quellen](#quellen)*

## Der Vergleich

| | OpenRadlr | Zwift | MyWhoosh | ROUVY | Kinomap |
| --- | --- | --- | --- | --- | --- |
| Preis | Kostenlos | [19,99 $ oder 19,99 € pro Monat, 199,99 $ oder 199,99 € pro Jahr; Zwift Plus 29,99 $ oder 29,99 € pro Monat](https://support.zwift.com/en_us/pricing-and-billing-faq-HygeG0ybH7) | Bezeichnet sich als kostenlose App | 19,99 € pro Monat oder 179,99 € pro Jahr (Tarif Single) | 11,99 € pro Monat oder 89,99 € pro Jahr |
| Testzeitraum | Nicht nötig | 14 Tage bei Monatsabos | Nicht nötig | 7 Tage, danach 20 km pro Monat kostenlos | 14 Tage, danach ein eingeschränkter kostenloser Modus |
| Plattformen | Chrome und Edge unter Windows, macOS, Android und ChromeOS; Android-App; iPhone und iPad über den Bluefy-Browser | Mac, iOS, Windows, Android, Apple TV | iOS, Android, macOS, PC | Windows, Mac, iOS, Android, iPad, Apple TV | iOS- und Android-Apps; eine Web-Ansicht auf anderen Geräten |
| Läuft im Browser | Ja | Nein, installierte App | Nein, installierte App | Nein, installierte App | Nein, Handy-App (eine Web-Ansicht zeigt sie nur auf einem anderen Gerät an) |
| Open Source, selbst hostbar | Ja, AGPL, ein Docker-Container | Kein öffentlicher Quellcode | Kein öffentlicher Quellcode | Kein öffentlicher Quellcode | Kein öffentlicher Quellcode |
| Konto nötig | Nein (optional, für die Sicherung) | Ja | Ja (Anmeldung) | Ja | Ja |
| Gruppenfahrten und Rennen | Ja, Bots füllen leere Straßen | Ja | Ja (Clubs, Events, Rennen) | Ja | Live-Multiplayer-Sitzungen |
| ERG-Workouts und .zwo-Import | Ja (.zwo, .erg, .mrc) | Ja | Workout-Import über den Web-Builder | Ja (.zwo, .erg, .mrc) | — |
| Strava-Upload | Ja, dazu Download als .fit, .gpx und .tcx | Ja | Ja | Ja | Ja |

Ein Strich bedeutet, dass wir die Antwort auf der Website des Produkts nicht prüfen konnten und nicht raten wollten. „Installierte App“ heißt: Die Website des Produkts nennt Apps für die einzelnen Plattformen und keine Möglichkeit, im Browser zu fahren.

## Was OpenRadlr anders macht

**Kein Abo und kein Konto.** Seite öffnen, Namen eintippen, Trainer verbinden, losfahren. Ohne Konto bleibt dein Profil mit Gewicht, FTP und Geräten auf deinem Gerät. Ein Konto ist optional: Es sichert Profil, Fortschritt und Fahrten und gleicht sie mit deinen anderen Geräten ab, die Herzfrequenz nur, wenn du es erlaubst. Für den vollen Zugang zu Zwift brauchst du ein kostenpflichtiges Abo. Bei ROUVY kannst du nach der Testphase bis zu 20 km pro Monat kostenlos fahren. Für Kinomap brauchst du ein Konto.

**Open Source und Selbst-Hosting.** Der Server ist in Rust geschrieben, der Client in reinem JavaScript, und ein einziger Docker-Container betreibt das Ganze. Ein Verein oder eine Schule kann einen eigenen Server auf einem kleinen VPS oder zu Hause betreiben. Keines der anderen Angebote kannst du selbst hosten. Außerdem ist OpenRadlr Teil von [OpenBikeNet](https://github.com/OpenBikeNet), einem offenen Protokoll, mit dem sich Fahrer verschiedener Indoor-Cycling-Apps auf gemeinsamen Strecken sehen können.

**Ein Browser genügt.** Unter Windows, macOS, auf Chromebooks oder Android mit Chrome oder Edge musst du nichts installieren, weil diese Browser über Web Bluetooth mit deinem Trainer sprechen können. Die [Browser-Seite](/de/im-browser/) erklärt das genauer. Für Android gibt es außerdem eine kostenlose App mit nativem Bluetooth, und auf dem iPhone oder iPad übernimmt der Bluefy-Browser diese Aufgabe.

**Bots halten die Straßen belebt.** Bots fahren mit, wenn wenige Leute online sind, immer als Bots gekennzeichnet, und sie machen Platz, sobald Fahrer dazukommen. Du bist auf der Hauptinsel selten allein, auch nicht um 6 Uhr morgens.

**Workouts, Schalten und Controller.** ERG-Workouts fahren die eingebauten Einheiten, selbst gebaute oder deine eigenen .zwo-, .erg- und .mrc-Dateien; Trainingspläne legen sie Woche für Woche aus. Virtuelles Schalten läuft über den Standard FTMS, sodass auch ein Single-Speed-Aufbau wie das Zwift Cog Gänge bekommt. Zwift Click, Play und Ride Controller sowie OpenBikeControl-Geräte schalten und lenken.

## Wo die anderen besser sind

Ehrlich zu sein ist wichtiger, als eine Tabelle zu gewinnen.

- **Größe.** Zwift hat mit Abstand die größte Community, mit Events, Rennen und strukturierten Trainingsplänen rund um die Uhr. OpenRadlr hat zwei Welten, die Hauptinsel und die Buchtinseln, und eine kleine Community.
- **Plattformen.** Es gibt keine iOS-App, und auf iPhone und iPad brauchst du den Bluefy-Browser. Zwift, MyWhoosh und ROUVY haben alle iOS-Apps, und Zwift und ROUVY haben Apple-TV-Apps.
- **ANT+.** OpenRadlr verbindet sich nur über Bluetooth. Ein Trainer, der ausschließlich ANT+ FE-C bietet, funktioniert noch nicht; ANT+ ist geplant.
- **Inhalte.** ROUVY zeigt echte Videos echter Straßen, und Kinomap ist um Videostrecken herum gebaut. OpenRadlr ist eine Spielwelt.
- **Feinschliff und Reichweite.** Die größeren Apps haben professionelle Rennligen, eine große Auswahl an Trainingsplänen und jahrelange Verfeinerung.

## Von Zwift wechseln

1. **Trainer prüfen.** Jeder Trainer mit Bluetooth FTMS oder Cycling Power funktioniert; die [Trainerliste](/de/smart-trainer/) zeigt, woran du das erkennst. Wenn dein Trainer nur ANT+ FE-C spricht, verbindet er sich noch nicht.
2. **Zwift schließen.** Ein Trainer nimmt nur eine steuernde Bluetooth-Verbindung an, also beende Zwift, bevor du dich in OpenRadlr verbindest. Eine andere App, die noch mit dem Trainer verbunden ist, ist eine häufige Ursache für „verbunden, aber 0 W“.
3. **Workouts mitbringen.** Exportiere deine Workouts als .zwo-Dateien und importiere sie in OpenRadlr (.erg und .mrc gehen auch); sie laufen im ERG-Modus.
4. **Controller mitbringen.** Ein Zwift Click, Play oder Ride Controller koppelt über *Controller*, schaltet Gänge, wechselt die Spur und bedient Menüs. Ein Zwift Cog funktioniert weiterhin, denn OpenRadlr schaltet per Software über FTMS.
5. **Strava-Verbindung behalten.** Verbinde Strava einmal und sende dann jede Fahrt am Ende selbst an Strava, als virtuelle Fahrt mit Karte.

Dein Zwift-Level, deine XP und Freischaltungen bleiben in Zwift. OpenRadlr beginnt mit einem neuen Profil, in dem du Gewicht und FTP einträgst, und das Spinning-Studio und die ERG-Ziele richten sich nach dieser FTP.

## So sieht eine erste Fahrt aus

Du öffnest die Seite in Chrome oder Edge, tippst einen Namen ein und verbindest den Trainer. Du wählst eine Strecke, es gibt Straßen durch Täler, an einer felsigen Küste entlang und über einen Pass auf der Hauptinsel, oder vier Inseln mit Brücken auf den Buchtinseln. Andere Fahrer sind schon unterwegs, du kannst dich also ans Hinterrad hängen, um Watt zu sparen, oder während des Countdowns bei einem Rennen mitfahren. Jede halbe Stunde startet ein Spinning-Kurs, wenn du lieber den Blöcken eines Coachs folgst. Danach siehst du deine Leistungskurve, deinen Puls und deine Höhenmeter und kannst die Fahrt an Strava senden oder die Datei herunterladen.

## Welche Lösung passt zu dir?

Wenn du eine riesige Community und planbasiertes Training willst, ist Zwift der Maßstab und kostet entsprechend. Wenn du eine kostenlose App zum Installieren und eine große Rennszene suchst, ist MyWhoosh einen Blick wert. Wenn echte Videostrecken am wichtigsten sind, passen ROUVY oder Kinomap besser. Wenn du kostenlos, ohne Konto, im Browser, Open Source oder mit eigenem Server fahren willst, probier OpenRadlr aus. Nichts hindert dich daran, mehrere zu nutzen.

Für einen noch breiteren Überblick vergleicht das Verzeichnis [Smart Trainer Apps](https://smarttrainerapps.com/) rund 150 Apps nebeneinander.

Du bist unsicher, ob dein Trainer funktioniert? Lies, welche [Smart Trainer kompatibel](/de/smart-trainer/) sind.

## Quellen

- Zwift · [Preise und Testphase](https://support.zwift.com/en_us/pricing-and-billing-faq-HygeG0ybH7) · [Eigene Workouts](https://support.zwift.com/en_us/custom-workouts-ryGOTVEPs)
- MyWhoosh · [Plattformen und Funktionen](https://www.mywhoosh.com/) · [Strava](https://www.giga.de/tech/mywhoosh-mit-strava-verbinden-so-geht-ihr-vor--01KJ5M9VPFVFWTNX38HPBB8NAT)
- ROUVY · [Preise](https://rouvy.com/pricing) · [Kostenlose Kilometer pro Monat](https://support.rouvy.com/hc/en-us/articles/12967187882385-Subscription-FAQ) · [Workout-Import](https://support.rouvy.com/hc/en-us/articles/33398875835921-Workouts-in-ROUVY)
- Kinomap · [Abos und Testphase](https://support.kinomap.com/hc/en-us/articles/115000932446-How-to-choose-your-Kinomap-subscription) · [Unterstützte Geräte](https://support.kinomap.com/hc/en-us/articles/360020422492-What-are-the-requirements-to-run-the-app-smoothly)
- OpenRadlr · [Unterstützte Geräte](https://github.com/Lethonium/OpenRadlr/blob/main/docs/devices.md)

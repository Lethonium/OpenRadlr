---
page: alternative
lang: de
title: Kostenlose Zwift Alternative mit Rennen und ERG
description: OpenRadlr, die kostenlose Open-Source-Alternative zu Zwift für Browser und Android. Preis, Plattformen und ERG im Vergleich mit MyWhoosh, ROUVY, Kinomap.
faq:
  - q: Gibt es eine komplett kostenlose Alternative zu Zwift?
    a: OpenRadlr ist kostenlos, ohne Abo und ohne gesperrte Funktionen, und MyWhoosh bezeichnet sich selbst als kostenlose Indoor-Cycling-App. Beide unterscheiden sich aber stark. OpenRadlr ist Open Source, läuft im Browser und braucht kein Konto; MyWhoosh ist eine installierte App ohne öffentlichen Quellcode.
  - q: Kann ich meine Zwift-Workouts in OpenRadlr nutzen?
    a: Ja. OpenRadlr importiert .zwo-Workoutdateien und fährt sie im ERG-Modus, in dem der Trainer die Zielwatt hält. Die Workout-Bibliothek von Zwift selbst gehört nicht dazu, aber jede .zwo-Datei, die du hast oder von einer Trainingsplan-Seite exportierst, funktioniert.
  - q: Funktioniert mein Zwift Click oder Play Controller mit OpenRadlr?
    a: Zwift Click, Play und Ride Controller können in OpenRadlr schalten und lenken, und auch OpenBikeControl-Controller funktionieren. Der Zwift Click v2 ist hier geprüft. Ein Zwift-Konto brauchst du dafür nicht.
  - q: Was hat Zwift, das OpenRadlr nicht hat?
    a: Eine viel größere Community, deutlich mehr Welten und Events, eine iOS-App und Unterstützung für ANT+ FE-C. OpenRadlr ist eine einzelne Insel, eine kleine Community und vorerst nur Bluetooth.
---

# Eine kostenlose Zwift Alternative

**OpenRadlr ist eine kostenlose Alternative zu Zwift.** Es kostet nichts, braucht kein Konto und läuft in Chrome oder Edge auf deinem Computer oder als Android-App. Du verbindest einen Bluetooth-Smart-Trainer und fährst auf einer 3D-Insel mit anderen Fahrern, Bots und ERG-Workouts. Es ist außerdem Open Source, du kannst also einen eigenen Server betreiben. Diese Seite vergleicht es ehrlich mit Zwift, MyWhoosh, ROUVY und Kinomap, auch mit dem, was OpenRadlr nicht kann.

*Stand: Dezember 2026. Preise und Funktionen ändern sich; die Quellen stehen im HTML-Kommentar der Seite und auf der jeweiligen Produktwebsite.*

## Der Vergleich

| | OpenRadlr | Zwift | MyWhoosh | ROUVY | Kinomap |
| --- | --- | --- | --- | --- | --- |
| Preis | Kostenlos | [19,99 $ oder 19,99 € pro Monat, 199,99 $ oder 199,99 € pro Jahr; Zwift Plus 29,99 $ oder 29,99 € pro Monat](https://support.zwift.com/en_us/pricing-faq-HygeG0ybH7) | Bezeichnet sich als kostenlose App | 19,99 € pro Monat oder 179,99 € pro Jahr (Tarif Single) | 11,99 € pro Monat oder 89,99 € pro Jahr |
| Testzeitraum | Nicht nötig | 14 Tage bei Monatsabos | Nicht nötig | 7 Tage | 14 Tage, danach ein eingeschränkter kostenloser Modus |
| Plattformen | Chrome und Edge unter Windows, macOS, Android und ChromeOS; Android-App; iPhone und iPad über den Bluefy-Browser | Mac, iOS, Windows, Android, Apple TV | iOS, Android, macOS, PC | Windows, Mac, iOS, Android, iPad, Apple TV | iOS- und Android-Apps; eine Web-Ansicht auf anderen Geräten |
| Läuft im Browser | Ja | Nein, installierte App | Nein, installierte App | Nein, installierte App | Nein, Handy-App (eine Web-Ansicht zeigt sie nur auf einem anderen Gerät an) |
| Open Source, selbst hostbar | Ja, AGPL, ein Docker-Container | Kein öffentlicher Quellcode | Kein öffentlicher Quellcode | Kein öffentlicher Quellcode | Kein öffentlicher Quellcode |
| Konto nötig | Nein (optional, für die Sicherung) | Ja | Ja (Anmeldung) | Ja | Ja |
| Gruppenfahrten und Rennen | Ja, Bots füllen leere Straßen | Ja | Ja (Clubs, Events, Rennen) | Ja | Live-Multiplayer-Sitzungen |
| ERG-Workouts und .zwo-Import | Ja | Ja | Workout-Import über den Web-Builder | Ja (.zwo, .erg, .mrc) | — |
| Strava-Upload | Ja, dazu Download als .fit, .gpx und .tcx | Ja | Ja | Ja | Ja |

Ein Strich bedeutet, dass wir die Antwort auf der Website des Produkts nicht prüfen konnten und nicht raten wollten. „Installierte App“ heißt: Die Website des Produkts nennt Apps für die einzelnen Plattformen und keine Möglichkeit, im Browser zu fahren.

## Was OpenRadlr anders macht

**Kein Abo und kein Konto.** Seite öffnen, Namen eintippen, Trainer verbinden, losfahren. Dein Profil mit Gewicht, FTP und Geräten bleibt auf deinem Gerät. Ein Konto ist optional und sichert nur deinen Fortschritt. Zwift und ROUVY brauchen eine bezahlte Mitgliedschaft, und Kinomap braucht ein Konto.

**Open Source und Selbst-Hosting.** Der Server ist in Rust geschrieben, der Client in reinem JavaScript, und ein einziger Docker-Container betreibt das Ganze. Ein Verein oder eine Schule kann einen eigenen Server auf einem kleinen VPS oder zu Hause betreiben. Keines der anderen Angebote kannst du selbst hosten.

**Ein Browser genügt.** Unter Windows, macOS, auf Chromebooks oder Android mit Chrome oder Edge musst du nichts installieren, weil diese Browser über Web Bluetooth mit deinem Trainer sprechen können. Die [Browser-Seite](/de/im-browser/) erklärt das genauer. Für Android gibt es außerdem eine kostenlose App mit nativem Bluetooth, und auf dem iPhone oder iPad übernimmt der Bluefy-Browser diese Aufgabe.

**Bots halten die Straßen belebt.** Bots fahren mit, wenn wenige Leute online sind, immer als Bots gekennzeichnet, und sie machen Platz, sobald Fahrer dazukommen. Du bist nie allein auf der Insel, auch nicht um 6 Uhr morgens.

**Workouts, Schalten und Controller.** ERG-Workouts fahren die eingebauten Einheiten oder deine eigenen .zwo-Dateien. Virtuelles Schalten läuft über den Standard FTMS, sodass auch ein Single-Speed-Aufbau wie das Zwift Cog Gänge bekommt. Zwift Click, Play und Ride Controller sowie OpenBikeControl-Geräte schalten und lenken.

## Wo die anderen besser sind

Ehrlich zu sein ist wichtiger, als eine Tabelle zu gewinnen.

- **Größe.** Zwift hat mit Abstand die größte Community, mit Events, Rennen und strukturierten Trainingsplänen rund um die Uhr. OpenRadlr hat eine Insel und eine kleine Community.
- **Plattformen.** Es gibt keine iOS-App, und auf iPhone und iPad brauchst du den Bluefy-Browser. Zwift, MyWhoosh und ROUVY haben alle iOS-Apps, und Zwift und ROUVY haben Apple-TV-Apps.
- **ANT+.** OpenRadlr verbindet sich nur über Bluetooth. Ein Trainer, der ausschließlich ANT+ FE-C bietet, funktioniert noch nicht; ANT+ ist geplant.
- **Inhalte.** ROUVY fährt echtes Video echter Straßen, und Kinomap ist um Videostrecken herum gebaut. OpenRadlr ist eine Spielwelt.
- **Feinschliff und Reichweite.** Die größeren Apps haben professionelle Rennligen, eine große Auswahl an Trainingsplänen und jahrelange Verfeinerung.

## Von Zwift wechseln

1. **Trainer prüfen.** Jeder Trainer mit Bluetooth FTMS oder Cycling Power funktioniert; die [Trainerliste](/de/smart-trainer/) zeigt, woran du das erkennst. Wenn dein Trainer nur ANT+ FE-C spricht, verbindet er sich noch nicht.
2. **Zwift schließen.** Ein Trainer nimmt nur eine steuernde Bluetooth-Verbindung an, also beende Zwift, bevor du dich in OpenRadlr verbindest. Eine andere App, die noch mit dem Trainer verbunden ist, ist eine häufige Ursache für „verbunden, aber 0 W“.
3. **Workouts mitbringen.** Exportiere deine Workouts als .zwo-Dateien und importiere sie in OpenRadlr; sie laufen im ERG-Modus.
4. **Controller mitbringen.** Ein Zwift Click, Play oder Ride Controller koppelt über *Controller*, schaltet Gänge, wechselt die Spur und bedient Menüs. Ein Zwift Cog funktioniert weiterhin, denn OpenRadlr schaltet per Software über FTMS.
5. **Strava-Verbindung behalten.** Verbinde Strava einmal und sende dann jede Fahrt am Ende selbst an Strava, als virtuelle Fahrt mit Karte.

Dein Zwift-Level, deine XP und Freischaltungen bleiben in Zwift. OpenRadlr beginnt mit einem neuen Profil, in dem du Gewicht und FTP einträgst, und das Spinning-Studio und die ERG-Ziele richten sich nach dieser FTP.

## So sieht eine erste Fahrt aus

Du öffnest die Seite in Chrome oder Edge, tippst einen Namen ein und verbindest den Trainer. Du wählst eine Strecke, es gibt Straßen durch Täler, an einer felsigen Küste entlang und über einen Pass. Andere Fahrer und Bots sind schon auf der Insel, du kannst dich also ans Hinterrad hängen, um Watt zu sparen, oder während des Countdowns bei einem Rennen mitfahren. Jede halbe Stunde startet ein Spinning-Kurs, wenn du lieber den Blöcken eines Coachs folgst. Danach siehst du deine Leistungskurve, deinen Puls und deine Höhenmeter und kannst die Fahrt an Strava senden oder die Datei herunterladen.

## Welche Lösung passt zu dir?

Wenn du eine riesige Community und planbasiertes Training willst, ist Zwift der Maßstab und kostet entsprechend. Wenn du eine kostenlose App zum Installieren und eine große Rennszene suchst, ist MyWhoosh einen Blick wert. Wenn echte Videostrecken am wichtigsten sind, passen ROUVY oder Kinomap besser. Wenn du kostenlos, ohne Konto, im Browser, Open Source oder mit eigenem Server fahren willst, probier OpenRadlr aus. Nichts hindert dich daran, mehrere zu nutzen.

Für einen noch breiteren Überblick vergleicht das Verzeichnis [Smart Trainer Apps](https://smarttrainerapps.com/) rund 150 Apps nebeneinander.

Du bist unsicher, ob dein Trainer funktioniert? Lies, welche [Smart Trainer kompatibel](/de/smart-trainer/) sind.

<!-- Sources, checked December 2026:
Zwift: https://support.zwift.com/en_us/pricing-faq-HygeG0ybH7 (prices, 14-day trial), https://www.zwift.com/pricing (platforms), https://support.zwift.com/en_us/custom-workouts-ryGOTVEPs (.zwo import), https://support.zwift.com/en_us/zwift-and-third-party-platforms-SypU0LdVr (Strava), https://support.zwift.com/en_us/cycling-activities-ryXAjrqYo (group rides, races)
MyWhoosh: https://www.mywhoosh.com/ (free app title, platforms, clubs, races, workout import), https://mywhoosh.com/docs/partner-connections/ and https://mywhoosh.com/docs/how-do-i-view-my-past-rides-on-mywhoosh/ (log-in, third-party connections; Strava not named there), https://www.giga.de/tech/mywhoosh-mit-strava-verbinden-so-geht-ihr-vor--01KJ5M9VPFVFWTNX38HPBB8NAT (Strava "Connect" button in the integrations list)
ROUVY: https://rouvy.com/pricing (prices, 7-day trial, platforms, account), https://support.rouvy.com/hc/en-us/articles/33398875835921-Workouts-in-ROUVY (.mrc/.erg/.zwo import), https://rouvy.com/strava, https://rouvy.com/goal/ride-indoor-together (group rides, races)
Kinomap: https://support.kinomap.com/hc/en-us/articles/115000932446-How-to-choose-your-Kinomap-subscription (plans, 14-day trial), https://www.kinomap.com/en-us/get-started, https://support.kinomap.com/hc/en-us/articles/360020422492-What-are-the-requirements-to-run-the-app-smoothly (platforms), https://support.kinomap.com/hc/en-us/articles/360001052646-Share-Your-Performance-with-the-World (Strava export), https://support.kinomap.com/hc/en-us/articles/16178254412948-How-do-I-create-a-Kinomap-account (account)
OpenRadlr: docs/devices.md, docs/app.md, README.md in the repository.
Smart Trainer Apps: https://smarttrainerapps.com/
-->

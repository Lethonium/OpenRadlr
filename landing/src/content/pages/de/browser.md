---
page: browser
lang: de
title: Indoor Cycling im Browser, ohne Installation
description: Indoor Cycling im Browser mit Chrome oder Edge, ohne Download. Smart Trainer per Bluetooth verbinden oder die kostenlose Android-App nutzen.
faq:
  - q: Kann ich im Webbrowser Indoor Cycling machen?
    a: Ja. Öffne OpenRadlr in Chrome oder Edge unter Windows, macOS, Android oder ChromeOS, verbinde deinen Smart Trainer per Bluetooth und fahr los. Du musst nichts herunterladen oder installieren.
  - q: Warum funktioniert es nicht in Safari oder Firefox?
    a: Für die Verbindung zu einem Trainer braucht es Web Bluetooth, eine Browserfunktion, die Chrome und Edge bieten, Safari und Firefox aber nicht. Ohne sie erreicht die Seite deinen Trainer nicht.
  - q: Funktioniert es auf dem iPhone oder iPad?
    a: Nicht in Safari. Der kostenlose Bluefy-Browser bringt Web Bluetooth auf iOS, öffne OpenRadlr also dort. Eine OpenRadlr-App für iOS gibt es nicht.
  - q: Brauche ich einen Trainer, um es auszuprobieren?
    a: Nein. Ohne Trainer kannst du die Buchtinseln zu Fuß, mit dem Rad oder mit dem Boot erkunden oder mit Handy-Paddles auf der Hauptinsel fahren.
---

# Indoor Cycling im Browser

**Mit OpenRadlr kannst du Indoor Cycling im Browser machen: Öffne die Seite in Chrome oder Edge, verbinde deinen Smart Trainer per Bluetooth und fahr los.** Es gibt keinen Download, kein Installationsprogramm und kein Konto. Es läuft unter Windows, macOS, Android und ChromeOS, und die Seite ist das vollständige Spiel: eine 3D-Inselwelt mit anderen Fahrern, Bots, Rennen, Gruppenkursen und ERG-Workouts. Auf dem iPhone oder iPad brauchst du den Bluefy-Browser, und auf Android kannst du stattdessen eine kostenlose App nutzen.

## Warum nur Chrome und Edge?

Eine Webseite kann nur dann mit deinem Trainer sprechen, wenn der Browser **Web Bluetooth** bietet, den Standard, mit dem eine Seite ein Bluetooth-Gerät verbinden kann, nachdem du es aus einer Liste gewählt hast. Chrome und Edge haben ihn. Safari und Firefox nicht, deshalb kann OpenRadlr von dort keinen Trainer erreichen. Das ist eine Grenze der Browser, nicht des Spiels.

Was wo funktioniert:

| Du nutzt | Browser | Funktioniert |
| --- | --- | --- |
| Windows, macOS, ChromeOS | Chrome oder Edge | Ja |
| Android | Chrome oder Edge | Ja, oder nutze die App |
| Android | App aus Google Play | Ja, mit nativem Bluetooth |
| iPhone, iPad | Bluefy-Browser | Ja |
| iPhone, iPad | Safari, Chrome | Kein Bluetooth |
| Beliebig | Firefox, Safari auf dem Mac | Kein Bluetooth |

## In zwei Minuten starten

1. Öffne die App in Chrome oder Edge.
2. Tipp einen Namen ein. Das ist die ganze Anmeldung.
3. Drück den Verbinden-Knopf für deinen Trainer und wähl ihn aus der Liste des Browsers. Erscheint nichts, weck den Trainer durch Treten und schließe jede andere App, die mit ihm verbunden ist.
4. Such dir eine Strecke aus und fahr los.

Ohne Konto bleibt dein Profil mit Gewicht, FTP und Geräten im Speicher deines Browsers auf diesem Gerät. Mehrere Fahrer können sich ein Gerät teilen. Ein optionales Konto sichert Profil, Fortschritt und Fahrten und gleicht sie mit deinen anderen Geräten ab, die Herzfrequenz nur, wenn du es erlaubst.

## Was die Android-App zusätzlich bietet

Die kostenlose Android-App in Google Play führt dasselbe Spiel mit **nativem Bluetooth** aus. Das heißt: keine Auswahl im Browser und dieselben Funktionen. Nimm die App, wenn du mit Handy oder Tablet fährst, und den Browser am Computer. Beide verbinden sich mit demselben Server, Fahrer aus beiden sind also auf denselben Straßen unterwegs. Es gibt keine iOS-App; auf dem iPhone oder iPad ist der Bluefy-Browser der Weg.

## Browser oder Desktop-Spiel?

Ein Browserspiel hat für Indoor Cycling echte Vorteile:

- **Keine Installation, keine Updates.** Die Seite ist immer die neueste Version. Vor deiner ersten Fahrt gibt es keinen 1-GB-Download.
- **Jeder Computer.** Ein Arbeitslaptop, ein Chromebook oder ein altes Tablet reicht, ohne dass etwas installiert wird.
- **Ein eigener Server ist einfach.** Open Source und ein Docker-Container: Ein Verein kann einen eigenen Server betreiben und gemeinsam fahren.
- **Das Handy als zweiter Bildschirm.** Koppel dein Handy als Cockpit neben dem Trainer und ordne Kacheln für Leistung, Puls und Zonen an.

Die Nachteile sind ebenfalls real. Ein Browserspiel erreicht nicht die Grafik einer nativen Engine auf einem Gaming-PC, und es hängt von Web Bluetooth ab, das nur manche Browser unterstützen. Auf einem schwachen Gerät fährt OpenRadlr in 2D oder als aufgezeichnetes Video, statt die volle 3D-Welt aufzubauen.

## Ausprobieren ohne Trainer

Wähl auf dem Startbildschirm **Inseln erkunden**, um zu Fuß, schwimmend, mit dem Fahrrad, dem Kajak oder dem Katamaran durch die Buchtinseln zu ziehen. Unterwegs triffst du die Fahrer auf ihren Strecken, und sie sehen dich. Oder wähl **Handy-Paddles** und tipp abwechselnd links und rechts, um auf der Hauptinsel mit ihren Fahrern und Bots zu fahren; Paddle-Fahrten bleiben in OpenRadlr, ohne Strava-Upload. Auch ein Leistungsmesser an einem klassischen Trainer funktioniert, ohne Widerstandssteuerung. Du bist nicht sicher, ob dein Trainer passt? Sieh dir die [Liste kompatibler Smart Trainer](/de/smart-trainer/) an. Du vergleichst mit Zwift und anderen? Die Seite zur [kostenlosen Zwift Alternative](/de/kostenlose-zwift-alternative/) hat die Tabelle.

## Deine Fahrten gehören dir

Jede Fahrt behält ihre Leistungskurve, ihren Puls und ihre Höhenmeter. Sende sie als virtuelle Fahrt mit Karte an Strava oder lade .fit-, .gpx- und .tcx-Dateien herunter. Open Source heißt: Du kannst nachlesen, was die Seite tut, und sie selbst hosten.

## Quellen

*Geprüft im Dezember 2026.*

- Web Bluetooth · [MDN](https://developer.mozilla.org/en-US/docs/Web/API/Web_Bluetooth_API) · [Browserunterstützung](https://caniuse.com/web-bluetooth)
- OpenRadlr · [Unterstützte Geräte](https://github.com/Lethonium/OpenRadlr/blob/main/docs/devices.md)

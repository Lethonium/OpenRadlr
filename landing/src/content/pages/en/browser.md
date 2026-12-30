---
page: browser
lang: en
title: Indoor cycling in your browser, no install
description: Ride indoor cycling in your browser with Chrome or Edge, no download. Connect a smart trainer over Bluetooth, or use the free Android app. What you need.
faq:
  - q: Can I do indoor cycling in a web browser?
    a: Yes. Open OpenRadlr in Chrome or Edge on Windows, macOS, Android or ChromeOS, connect your smart trainer over Bluetooth, and ride. There is nothing to download or install.
  - q: Why does it not work in Safari or Firefox?
    a: Connecting to a trainer needs Web Bluetooth, a browser feature that Chrome and Edge offer and Safari and Firefox do not. Without it the page cannot reach your trainer.
  - q: Does it work on an iPhone or iPad?
    a: Not in Safari. The free Bluefy browser adds Web Bluetooth on iOS, so open OpenRadlr there. There is no OpenRadlr iOS app.
  - q: Do I need a trainer to try it?
    a: No. Without a trainer you can explore the Bay Islands on foot, by bicycle or by boat, or ride the Main Island with phone paddles.
---

# Indoor cycling in your browser

**You can do indoor cycling in your browser with OpenRadlr: open the page in Chrome or Edge, connect your smart trainer over Bluetooth, and ride.** There is no download, no installer and no account. It works on Windows, macOS, Android and ChromeOS, and the page is the full game: a 3D island with other riders, bots, races, group classes and ERG workouts. On an iPhone or iPad you need the Bluefy browser, and on Android you can use a free app instead.

## Why only Chrome and Edge?

A web page can only talk to your trainer if the browser offers **Web Bluetooth**, the standard that lets a page connect to a Bluetooth device after you pick it from a list. Chrome and Edge include it. Safari and Firefox do not, so OpenRadlr cannot reach a trainer from them. This is a limit of the browsers, not of the game.

What works where:

| You use | Browser | Works |
| --- | --- | --- |
| Windows, macOS, ChromeOS | Chrome or Edge | Yes |
| Android | Chrome or Edge | Yes, or use the app |
| Android | Google Play app | Yes, with native Bluetooth |
| iPhone, iPad | Bluefy browser | Yes |
| iPhone, iPad | Safari, Chrome | No Bluetooth |
| Any | Firefox, Safari on Mac | No Bluetooth |

## How to start in two minutes

1. Open the app in Chrome or Edge.
2. Type a name. That is the whole sign-up.
3. Press the connect button for your trainer and choose it from the browser's list. If nothing appears, wake the trainer by pedalling, and close any other app that is connected to it.
4. Pick a route and ride.

Without an account, your profile with weight, FTP and devices stays in your browser's storage on that device. Several riders can share one device. An optional account backs up your profile, progress and rides and syncs them to your other devices, with heart rate only if you allow it.

## What the Android app adds

The free Android app on Google Play runs the same game with **native Bluetooth**. That means no browser picker and the same features. Pick the app if you ride on a phone or tablet; pick the browser on a computer. Both connect to the same server, so riders from either appear on the same roads. There is no iOS app; the Bluefy browser is the way on an iPhone or iPad.

## Browser or desktop game?

A browser game has real advantages for indoor cycling:

- **No install or update.** The page is always the latest version. There is no 1 GB download before your first ride.
- **Any computer.** A work laptop, a Chromebook or a spare tablet will do, with nothing installed.
- **Your own server is easy.** Open source and one Docker container: a club can run its own server and ride together.
- **Phone as a second screen.** Pair your phone as a cockpit next to the trainer and arrange tiles for power, heart rate and zones.

The trade-offs are real too. A browser game cannot match the graphics of a native engine on a gaming PC, and it depends on Web Bluetooth, which only some browsers support. On a weak device, OpenRadlr rides in 2D or as a recorded video instead of building the full 3D world.

## Try it without a trainer

Choose **Explore the islands** on the start screen to walk, swim, take a bicycle, a kayak or the catamaran around the Bay Islands. You meet the riders on their routes, and they see you. Or pick **Phone paddles** and tap left and right in turn to ride the Main Island with its riders and bots; paddle rides stay in OpenRadlr, with no Strava upload. A power meter on a classic trainer also works, without resistance control. Not sure your trainer fits? See the [list of compatible trainers](/trainers/). Comparing with Zwift and others? The [free Zwift alternative](/free-zwift-alternative/) page has the table.

## Your rides stay yours

Every ride keeps its power curve, heart rate and climbing. Send it to Strava as a virtual ride with a map, or download .fit, .gpx and .tcx files. Open source means you can read what the page does and host it yourself.

## Sources

*Checked in December 2026.*

- Web Bluetooth · [MDN](https://developer.mozilla.org/en-US/docs/Web/API/Web_Bluetooth_API) · [Browser compatibility](https://caniuse.com/web-bluetooth)
- OpenRadlr · [Supported devices](https://github.com/Lethonium/OpenRadlr/blob/main/docs/devices.md)

---
page: alternative
lang: en
title: Free Zwift alternative with races and ERG
description: OpenRadlr is a free, open-source Zwift alternative for browser and Android. Compare price, platforms and ERG with Zwift, MyWhoosh, ROUVY and Kinomap.
faq:
  - q: Is there a completely free alternative to Zwift?
    a: OpenRadlr is free with no subscription and no paywalled features, and MyWhoosh describes itself as a free indoor cycling app. They differ a lot in what they are. OpenRadlr is open source, runs in a browser and needs no account; MyWhoosh is an installed app without public source code.
  - q: Can I use my Zwift workouts in OpenRadlr?
    a: Yes. OpenRadlr imports .zwo, .erg and .mrc workout files and runs them in ERG mode, where the trainer holds the target watts. Zwift's own workout library is not part of OpenRadlr, but any .zwo file you have or export from a training-plan site works.
  - q: Does OpenRadlr work with my Zwift Click or Play controller?
    a: Zwift Click, Play and Ride controllers can shift and steer in OpenRadlr, and OpenBikeControl controllers work too. The Zwift Click v2 is verified here. You do not need a Zwift account for that.
  - q: What does OpenRadlr not have that Zwift has?
    a: A much bigger crowd, many more worlds and events, an iOS app and ANT+ FE-C support. OpenRadlr is two worlds, a small community and Bluetooth only for now.
---

# A free Zwift alternative

**OpenRadlr is a free alternative to Zwift.** It costs nothing, needs no account, and runs in Chrome or Edge on your computer or in an Android app. You connect a Bluetooth smart trainer and ride 3D islands with other riders, bots and ERG workouts. It is also open source, so you can host your own server. This page compares it honestly with Zwift, MyWhoosh, ROUVY and Kinomap, including what OpenRadlr cannot do.

*Checked on 30 December 2026. Prices and features may change. [Sources](#sources)*

## The comparison

| | OpenRadlr | Zwift | MyWhoosh | ROUVY | Kinomap |
| --- | --- | --- | --- | --- | --- |
| Price | Free | [$19.99 or €19.99 per month, $199.99 or €199.99 per year; Zwift Plus $29.99 or €29.99 per month](https://support.zwift.com/en_us/pricing-and-billing-faq-HygeG0ybH7) | Described as a free app | €19.99 per month or €179.99 per year (Single plan) | €11.99 per month or €89.99 per year |
| Free trial | Not needed | 14 days on monthly plans | Not needed | 7 days, then 20 km free per month | 14 days, then a limited free mode |
| Platforms | Chrome and Edge on Windows, macOS, Android and ChromeOS; Android app; iPhone and iPad through the Bluefy browser | Mac, iOS, Windows, Android, Apple TV | iOS, Android, macOS, PC | Windows, Mac, iOS, Android, iPad, Apple TV | iOS and Android apps; a web screen on other devices |
| Runs in a browser | Yes | No, installed app | No, installed app | No, installed app | No, phone app (a web screen only displays it on another device) |
| Open source, self-hostable | Yes, AGPL, one Docker container | No public source code | No public source code | No public source code | No public source code |
| Account required | No (optional, for backup) | Yes | Yes (log in) | Yes | Yes |
| Group rides and races | Yes, with bots filling quiet roads | Yes | Yes (clubs, events, races) | Yes | Live multiplayer sessions |
| ERG workouts and .zwo import | Yes (.zwo, .erg, .mrc) | Yes | Workout import through its web builder | Yes (.zwo, .erg, .mrc) | — |
| Strava upload | Yes, plus .fit, .gpx and .tcx download | Yes | Yes | Yes | Yes |

A dash means we could not verify the answer on the product's own website and did not want to guess. "Installed app" means the product's own website lists apps for each platform and no way to ride in a browser.

## Where OpenRadlr is different

**No subscription and no account.** Open the page, type a name, connect the trainer, ride. Without an account, your profile with weight, FTP and devices stays on your device. An account is optional: it backs up your profile, progress and rides and syncs them to your other devices, with heart rate only if you allow it. Zwift requires a paid membership for full access. After the trial, ROUVY lets you ride up to 20 km a month for free. Kinomap requires an account.

**Open source and self-hosting.** The server is written in Rust, the client is plain JavaScript, and one Docker container runs the whole thing. A club or a school can run its own server on a small VPS or at home. None of the others can be hosted by you. OpenRadlr is also part of [OpenBikeNet](https://github.com/OpenBikeNet), an open protocol for letting riders of different indoor cycling apps see each other on shared tracks.

**A browser is enough.** There is nothing to install on Windows, macOS, Chromebooks or Android with Chrome or Edge, because these browsers can talk to your trainer through Web Bluetooth. The [browser page](/browser/) explains this in detail. Android also has a free app with native Bluetooth, and on an iPhone or iPad the Bluefy browser does the job.

**Bots keep the roads busy.** Bots ride along when few people are online, always marked as bots, and they make room as riders join. You are rarely alone on the Main Island, even at 6 am.

**Workouts, shifting and controllers.** ERG workouts run the built-in sessions, ones you build yourself, or your own .zwo, .erg and .mrc files, and training plans lay them out week by week. Virtual shifting works over standard FTMS, so a single-speed setup such as the Zwift Cog gets gears. Zwift Click, Play and Ride controllers and OpenBikeControl devices shift and steer.

## Where the others are better

Being honest matters more than winning a table.

- **Size.** Zwift has the biggest crowd by far, with events, races and structured training plans around the clock. OpenRadlr has two worlds, the Main Island and the Bay Islands, and a small community.
- **Platforms.** There is no iOS app, and on iPhone and iPad you need the Bluefy browser. Zwift, MyWhoosh and ROUVY all have iOS apps, and Zwift and ROUVY have Apple TV apps.
- **ANT+.** OpenRadlr connects over Bluetooth only. A trainer that offers ANT+ FE-C alone does not work yet; ANT+ is planned.
- **Content.** ROUVY rides real video of real roads, and Kinomap is built around video routes. OpenRadlr is a game world.
- **Polish and reach.** The bigger apps have professional racing leagues, a large library of training plans and years of refinement.

## Switching from Zwift

1. **Check the trainer.** Any trainer that offers Bluetooth FTMS or Cycling Power works; the [trainer list](/trainers/) shows how to tell. If your trainer only speaks ANT+ FE-C, it will not connect yet.
2. **Close Zwift.** A trainer accepts one Bluetooth control connection, so quit Zwift before you connect in OpenRadlr. Another app still connected to the trainer is a common cause of "connected but 0 W".
3. **Bring your workouts.** Export your workouts as .zwo files and import them in OpenRadlr (.erg and .mrc work too); they run in ERG mode.
4. **Bring your controller.** A Zwift Click, Play or Ride controller pairs through *Controller* and shifts gears, changes lanes and operates menus. A Zwift Cog still works, since OpenRadlr does the shifting in software over FTMS.
5. **Keep your Strava link.** Connect Strava once, then send each ride to Strava yourself when it ends, as a virtual ride with a map.

Your Zwift level, XP and unlocks stay in Zwift. OpenRadlr starts from a fresh profile where you enter your weight and FTP, and the spin studio and ERG targets follow that FTP.

## What a first ride looks like

You open the page in Chrome or Edge, type a name and connect the trainer. You pick a route, and there are roads in valleys, along a rocky coast and over a col on the Main Island, or four islands joined by bridges in the Bay Islands. Other riders are already out there, so you can sit on a wheel to save watts, or join a race during its countdown. Every half hour a spin studio class starts if you prefer to follow a coach's blocks. Afterwards you see your power curve, heart rate and climbing, and you can send the ride to Strava or download the file.

## Which one should you use?

If you want a huge community and plan-driven training, Zwift is the benchmark and costs accordingly. If you want a free app you install and a large racing scene, MyWhoosh is worth a look. If real-world video routes matter most, ROUVY or Kinomap fit better. If you want free, no account, in the browser, open source, or a server of your own, try OpenRadlr. Nothing stops you from using several.

For an even wider view, the directory [Smart Trainer Apps](https://smarttrainerapps.com/) compares about 150 apps side by side.

Not sure whether your trainer works? Read which [trainers are compatible](/trainers/).

## Sources

- Zwift · [Pricing and trials](https://support.zwift.com/en_us/pricing-and-billing-faq-HygeG0ybH7) · [Custom workouts](https://support.zwift.com/en_us/custom-workouts-ryGOTVEPs)
- MyWhoosh · [Platforms and features](https://www.mywhoosh.com/) · [Strava](https://www.giga.de/tech/mywhoosh-mit-strava-verbinden-so-geht-ihr-vor--01KJ5M9VPFVFWTNX38HPBB8NAT)
- ROUVY · [Pricing](https://rouvy.com/pricing) · [Free monthly distance](https://support.rouvy.com/hc/en-us/articles/12967187882385-Subscription-FAQ) · [Workout imports](https://support.rouvy.com/hc/en-us/articles/33398875835921-Workouts-in-ROUVY)
- Kinomap · [Subscriptions and trial](https://support.kinomap.com/hc/en-us/articles/115000932446-How-to-choose-your-Kinomap-subscription) · [Supported devices](https://support.kinomap.com/hc/en-us/articles/360020422492-What-are-the-requirements-to-run-the-app-smoothly)
- OpenRadlr · [Supported devices](https://github.com/Lethonium/OpenRadlr/blob/main/docs/devices.md)

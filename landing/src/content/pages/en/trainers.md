---
page: trainers
lang: en
title: Compatible smart trainers and how to connect
description: Which smart trainers work with OpenRadlr? Any with Bluetooth FTMS or Cycling Power. Tips for Wahoo, Tacx, Elite, Saris, Wattbike, JetBlack, Van Rysel.
faq:
  - q: Does my smart trainer work with OpenRadlr?
    a: If it connects over Bluetooth and offers FTMS (Fitness Machine Service) or Cycling Power, yes. Most trainers sold in the last years do. A trainer that speaks only ANT+ FE-C, or only a proprietary protocol, does not work yet.
  - q: Does OpenRadlr work with ANT+ trainers?
    a: Not yet. ANT+ FE-C is planned for the native apps. Many ANT+ trainers also offer Bluetooth FTMS, and those work.
  - q: Which trainers have you tested?
    a: The Wahoo KICKR Core and the Van Rysel D500, and the Zwift Click v2 controller. Everything else on this page is based on the manufacturers' own statements about FTMS, not on our own tests. Tell us what works for you.
  - q: Can I use a power meter on a classic trainer?
    a: Yes. A Bluetooth power meter shows your power and drives the game, but without resistance control a classic trainer cannot follow the road's gradient or hold ERG targets.
---

# Compatible smart trainers

**OpenRadlr works with any smart trainer that connects over Bluetooth and offers FTMS or Cycling Power.** FTMS is the Fitness Machine Service, the open standard that most trainers sold in the last few years use for power, cadence and resistance control. Cycling Power is the older standard that power meters and some trainers use. If your trainer lists "Bluetooth FTMS" in its specifications, it should work. We have tested a Wahoo KICKR Core and a Van Rysel D500; the other brands below are based on what the manufacturers say.

## How to tell whether your trainer works

1. **Look for Bluetooth FTMS or Bluetooth Cycling Power** in the specifications or the manual. Marketing words such as "smart", "interactive" or "Zwift compatible" do not tell you; the protocol name does.
2. **ANT+ FE-C alone is not enough.** OpenRadlr talks Bluetooth only for now (ANT+ is planned). Most trainers that offer ANT+ FE-C also offer Bluetooth FTMS.
3. **Check on the start screen.** Connect the trainer in OpenRadlr. If the setup screen shows live power and cadence, it works. *Device diagnostics* lists the services found, and *Copy report* puts everything on the clipboard for a bug report.

You need Chrome or Edge on Windows, macOS, Android or ChromeOS, the free Android app, or the Bluefy browser on an iPhone or iPad. Safari cannot talk to Bluetooth devices. More in [riding in the browser](/browser/).

## Brand by brand

The table says what each manufacturer publishes about Bluetooth FTMS. "Tested" means we rode it ourselves in OpenRadlr; nothing else is marked tested.

| Brand | What the maker says | Tested | Connection tip |
| --- | --- | --- | --- |
| Wahoo (KICKR, CORE, BIKE) | [Wahoo's indoor cycling page](https://www.wahoofitness.com/devices/indoor-cycling/view-all) says current KICKR models speak ANT+ FE-C and Bluetooth FTMS. Older units got FTMS in firmware: Wahoo's release notes list it for the KICKR 2018 (v4), the 2020 (v5) and the CORE, from June 2021; the original to v3 KICKRs have no FTMS entry in the notes we found. | KICKR Core | Update the firmware in the Wahoo app first, then close it and Zwift. Newer Wahoo trainers allow several Bluetooth connections, but two apps that both send resistance commands fight each other. |
| Tacx (Garmin) | [Garmin's Tacx developer page](https://developer.garmin.com/tacx-trainer/overview) documents FTMS control and Cycling Power for current Tacx trainers, with a per-model table and firmware notes. Older models (Flow, Vortex, Bushido, the original NEO) may lack Bluetooth FTMS, so check your model there. | No | Check the model's firmware notes on that page, update it with Garmin's Tacx apps, and close the Tacx Training app before you connect. |
| Elite (Suito, Direto, Rivo, Justo) | An Elite forum reply says its interactive trainers use ANT+ FE-C and Bluetooth FTMS; the [Rivo spec sheet](https://api.elite-it.com/assets/documents/Schede-tecniche/RIVO-2025_EN.pdf) lists FTMS (after a firmware update). | No | Pair inside the app, not in your phone's Bluetooth settings. Keep the firmware current with My E-Training, and move other Bluetooth devices away during calibration. |
| Saris (H3, H3 Plus, MP1) | [Saris's H3 page](https://saris.com/products/h3-direct-drive-smart-trainer) says the H3 connects with dual ANT+ FE-C and Bluetooth FTMS. We found no FTMS statement for the MP1. | No | Saris says the H3 gets firmware updates over the air from a Bluetooth device: run the update before your first ride, and close other apps that may hold the trainer. |
| Wattbike (Atom, AtomX) | Wattbike says its Atom works with any ANT+ FE-C or Bluetooth FTMS app. The [third-party app guide](https://support.wattbike.com/en-GB/how-to-use-third-party-apps-with-your-wattbike-atomx-2477627) covers the AtomX. | No | Select the ID shown on the bike's touchscreen. Wattbike warns that the app which connects last controls the bike, so close the Hub app first. |
| JetBlack (Victory, Volt) | JetBlack's [Victory support page](https://support.jetblackcycling.com/how-do-i-connect-my-victory-smart-trainer-to-blue-tooth-apps-and-wifi) describes Bluetooth pairing; it does not name FTMS, but independent reviews report FTMS on the Victory. We did not verify the Volt. | No | Fully close the JetBlack Trainer app before connecting anything else. Use Bluetooth, not Wi-Fi, for OpenRadlr. |
| Van Rysel (D500, D100) | Decathlon's product listings give the D500 Bluetooth FTMS and ANT+. | D500 | [Decathlon recommends](https://support.decathlon.co.uk/van-rysel-d500-d900) the OneLap Fit app for setup and updates; close it before you ride. |
| Others | Look for "Bluetooth FTMS" or "Bluetooth Cycling Power" on the spec sheet. | – | Update the firmware, and close every other app that may hold the trainer. |

## Why "close the other app" comes first

A trainer accepts one Bluetooth connection that controls it. If Zwift, the manufacturer's phone app or a bike computer is still connected, OpenRadlr may connect but receive no data. The usual symptom is "connected but 0 W". Close the other app, wait a few seconds, reconnect. Some trainers allow a second connection for reading data only, which is why the brand's own app can usually stay open in a passive mode, but when in doubt close it.

If power still reads zero: check the trainer's LED or display to see whether it believes it is connected, power-cycle the trainer, and open *Device diagnostics* to see which services were found. Some trainers report power only through Cycling Power, which OpenRadlr handles.

## Controllers, heart rate and power meters

- **Controllers.** Zwift Click, Play and Ride controllers and OpenBikeControl devices shift gears, change lanes and operate menus. The Zwift Click v2 is verified; Play and Click v1 are untested. Pair them with *Connect controller*.
- **Heart rate.** Any Bluetooth heart rate strap works, and its data stays on your device. Many trainers can also relay heart rate.
- **A power meter on a classic trainer.** A Bluetooth power meter on your bike lets you ride the game with a dumb trainer. You get your power, but no resistance control, so the trainer cannot follow gradients or hold ERG targets.
- **No trainer at all?** The start screen has a simulated trainer: set your power with the arrow keys and try the island.

## Gears without a gearbox

The Zwift Cog is a passive sprocket. OpenRadlr's virtual shifting works over standard FTMS: it changes the resistance the trainer applies, so a single-speed setup gets 24 gears on any FTMS trainer in simulation mode. You enter your real gear once on the setup screen.

Does your trainer work, or not? [Open an issue on GitHub](https://github.com/Lethonium/OpenRadlr/issues) with the *Copy report* text and we will add it to the list. If you are comparing apps before you buy, see the [free Zwift alternative](/free-zwift-alternative/) page.

<!-- Sources, checked December 2026:
Wahoo: https://www.wahoofitness.com/devices/indoor-cycling/view-all, https://support.wahoofitness.com/hc/en-us/articles/360000456959-KICKR-CORE-smart-trainer-Information-and-FAQ, https://support.wahoofitness.com/hc/en-us/articles/360014828799 (multi-connection note), https://support.wahoofitness.com/hc/en-us/articles/360016826680-KICKR-v5-2020-Firmware-Release-Notes, .../360000219840-KICKR-v4-2018-Firmware-Release-Notes, .../360000217839-KICKR-CORE-Firmware-Release-Notes (FTMS added June 2021)
Tacx/Garmin: https://developer.garmin.com/tacx-trainer/overview, Elite: http://forum.elite-it.com/ (official forum), https://api.elite-it.com/assets/documents/Schede-tecniche/RIVO-2025_EN.pdf, https://www.elite-it.com/en/home-trainers/smart-trainers/rivo-with-zwift-cog-and-click
Saris: https://saris.com/products/h3-direct-drive-smart-trainer
Wattbike: https://wattbike.com/pages/wattbike-faq, https://support.wattbike.com/en-GB/how-to-use-third-party-apps-with-your-wattbike-atomx-2477627
JetBlack: https://support.jetblackcycling.com/how-do-i-connect-my-victory-smart-trainer-to-blue-tooth-apps-and-wifi, https://dcrainmaker.com/2024/11/jetblack-victory-trainer-review.html
Van Rysel: https://www.decathlon.ie/p/338361-216473-interactive-turbo-trainer-d500.html, https://support.decathlon.co.uk/van-rysel-d500-d900
OpenRadlr: docs/devices.md in the repository.
-->

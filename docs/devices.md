# Devices

On Android, [get OpenRadlr on Google Play](https://play.google.com/store/apps/details?id=com.openradlr.app)
to connect fitness devices through native Bluetooth. For browser rides, use
Chrome or Edge on Windows, macOS, Android or ChromeOS. See the [app guide](app.md)
for native builds and testing.

| Device | Protocol | Status |
| --- | --- | --- |
| Smart trainers (e.g. Wahoo KICKR Core, Van Rysel D500) | Bluetooth FTMS `0x1826` and/or Cycling Power `0x1818` | Supported: power, cadence, simulation mode |
| Treadmills | Bluetooth FTMS `0x1826` with *Treadmill Data* `0x2ACD` | Read only, with estimated power. Tested with byte fixtures only: [reports welcome](https://github.com/Lethonium/OpenRadlr/issues/45) |
| Speed sensors on a trainer without electronics | Bluetooth Cycling Speed and Cadence `0x1816` | Read only, with estimated power. Tested with byte fixtures only |
| Heart rate straps | Bluetooth Heart Rate `0x180D` | Supported, shown locally only |
| Power meters (pedals, crank, spider) next to a trainer | Bluetooth Cycling Power `0x1818` | Supported: power, and cadence if the meter counts crank turns. Tested with byte fixtures only |
| Zwift Cog (single gear) | none — a passive sprocket | Supported via virtual shifting over FTMS |
| Zwift Click v2 (two-piece), Ride, Play, Click v1 | proprietary Bluetooth protocol (unencrypted mode) | Supported: shifting, lanes, menus. Verified with a Click v2 on Android and macOS Chrome (its left half locks after ~1 min: see below); Play and Click v1 are untested |
| OpenBikeControl controllers (and apps such as BikeControl that act as one) | [OpenBikeControl](https://github.com/OpenBikeControl/openbikecontrol-protocol) over Bluetooth | Supported: shifting, lanes, menus, power ±, camera, photo. Tested with byte fixtures only |
| ANT+ FE-C | ANT+ USB stick | Planned for native clients |

## FTMS

The client requests control (`0x00`), starts (`0x07`) and then sends
*Set Indoor Bike Simulation Parameters* (`0x11`) whenever the server reports a
new grade: wind 0 m/s, grade in 0.01 %, the server's Crr (`joined.physics`,
0.005; 0.004 from an older server), Cw 0.51 kg/m. Without virtual shifting the
grade is scaled by Climb feel first (positive grades × difficulty, descents × 0.5).

In ERG mode the client sends *Set Target Power* (`0x05`, watts) instead; the
trainer then holds that power regardless of cadence. Grade and power commands
share one write queue, so they never overlap.

*Indoor Bike Data* (`0x2AD2`) supplies power, cadence and sometimes heart rate.
Codecs live in `client/public/js/ble/ftms.js` and are unit-tested with byte fixtures.

## Connecting a trainer

`SmartTrainer.connect` (in `ble/devices.js`) is defensive, because trainers
implement the standards differently:

1. Accept devices offering FTMS **or** Cycling Power; request both services.
2. Subscribe to every data source first: FTMS *Indoor Bike Data* and
   *Cycling Power Measurement* (`0x2A63`, cadence derived from crank revolutions).
3. Only then take control (request control, start). If that fails, data still flows.
4. Merge the sources: a source that reports real values wins over one that only
   sends zeros; Cycling Power is preferred when both are active.
5. Grade writes never overlap (one GATT operation at a time); only the latest
   pending grade is written.

## Riding with a power meter

A rider with a power meter on the bike adds it on the start screen, under the
trainer. The ride, the recording and the server then use the meter's power and
cadence (the trainer's cadence if the meter sends none). Resistance, ERG and
virtual shifting stay with the trainer. It is offered with a smart trainer only;
a meter without one can be connected as the trainer itself.

`RideSession` picks the source: the meter counts while its last packet is at
most 3 s old or until it disconnects, then the trainer steps in. The feed says
so, and says when the meter is back. A meter that falls asleep while nobody
pedals is no dropout. The Android app follows the same rule in the background
(`RideEngine.java`).

**ERG:** the trainer still holds the target by its own measurement, so a meter
that reads differently shows a few watts more or less than the target.

## Treadmills

A treadmill that speaks FTMS connects with the same button as a trainer. Your avatar still rides a
bike; the game turns your run into watts.

- **Read only.** The client never asks a treadmill for control and never writes to it. You set speed
  and incline on the treadmill; the road does not change them.
- **The estimate** (`ble/treadmillPower.js`) is the cycling power that takes the same oxygen, from the
  ACSM equations for walking, running and leg cycling, with your weight. 10 km/h on the flat is about
  2.8 W/kg. It fits a steady run of an average runner; holding the rails or a very light step is not
  seen.
- A stopped belt is 0 W, so the ride pauses as usual.
- The treadmill's own power field is not used. It is in the raw packets of the diagnostics.
- In the Android app the run is recorded only while the app is open and in front; its background
  recording knows trainers only.
- As with power from heart rate, others see that it is an estimate. Group rides are open. There are
  no races, achievements, goals, ride files or Strava upload.

## Speed sensors on a classic trainer

A trainer without electronics works with a Bluetooth speed sensor on the rear wheel (#253). It connects
with the trainer's button.

- **The rider's trainer** is set under the button: fluid, magnetic or wind, its watts at 30 km/h, and the
  tyre's circumference. The trainer's manual or its maker's website shows the watts at a speed. The
  settings stay on this device.
- **The estimate** (`ble/speedSensor.js`) follows the shape of the resistance: a magnetic trainer grows
  with the speed, wind and fluid grow mostly with its cube. The curve goes through the rider's own watts at
  30 km/h. Tyre pressure, roller pressure and temperature change the real number.
- **Measured power goes first.** A device that also has FTMS or Cycling Power is read there instead.
- A speed above 120 km/h is left out: the sensor's counter started again.
- In the Android app the ride is recorded only while the app is open and in front, as with a treadmill.
- A sensor for cadence only gives no power, so the ride says that no data arrives.
- The road does not change the resistance: shift gears to feel a climb.
- The same rules as for every estimate: others see it, group rides are open, and there are no races,
  achievements, goals, ride files or Strava upload.

## Diagnostics

The setup screen shows live power and cadence as soon as a trainer is
connected, and *Device diagnostics* lists the services found, subscriptions,
control point answers and the first 20 raw packets per source in hex.
*Copy report* puts all of it on the clipboard for a bug report. During a ride,
the Trainer panel warns if no data arrived for 5 seconds.

Common causes of "connected but 0 W": another app (Zwift, the manufacturer's
phone app) is still connected to the trainer, or the trainer reports power only
via Cycling Power (now handled).

## Virtual shifting (Zwift Cog and single-gear setups)

The Zwift Cog has no electronics; it is a sprocket that keeps the chain in one
gear. Zwift's own virtual shifting relies on proprietary trainer firmware. OpenRadlr
instead shifts **in the app over standard FTMS**, which works with any FTMS trainer
in simulation mode, Cog or not:

- 24 virtual gears (ratio 0.75 to 5.0); the rider enters the real gear
  (chainring × cog) on the setup screen.
- For virtual ratio *r* and real ratio *r₀* (k = r / r₀) the trainer resists
  with `k · max(F_road(v), F_floor)`, where *v* is the rider's speed in the
  game: each gear changes the force by its own step (about 9 %), whatever the
  cadence. `F_floor` (1.5 % in the real gear) leaves something to push against
  on descents. The app solves for the grade that produces this force and sends
  it with no air drag of the trainer's own (`cw` 0), so the trainer adds nothing
  that depends on its wheel speed (`ride/virtualShifting.js`, unit-tested). It
  is re-sent as the speed changes.
- `F_road` uses the server's numbers for this rider: mass with the bike, drag
  area, Crr and air density from `joined.physics` (see
  [ADR 0019](adr/0019-calibrated-physics.md)). The same Crr goes to the trainer,
  since the app assumes the trainer adds it.
- Climb feel doesn't apply with gears, and its sliders hide: the gears make a
  climb as easy as the rider wants (#22).
- Changes of grade reach the trainer eased in over a few seconds (at most
  1.5 % per second), shifts at once. The server measures grades over 50 m of
  road, so they don't step at every point of the route.
- Gears only change how hard a pedal stroke feels. Power still decides the speed
  on the server, exactly like real gears.

Shift with <kbd>E</kbd>/<kbd>Q</kbd>, <kbd>+</kbd>/<kbd>−</kbd>, a Zwift or OpenBikeControl controller or the on-screen buttons.

## Zwift Click, Play and Ride

Pair a controller with *Connect controller* on the start screen (a Play pair is
two devices: connect each half). See [ADR 0012](adr/0012-zwift-controllers.md)
for why and how.

**Protocol** (`ble/zwiftProtocol.js`, unit-tested with byte fixtures). Zwift's
protocol is proprietary; this follows public community notes and uses only the
unencrypted mode:

- The picker shows devices with Zwift's manufacturer ID `0x094A` or a name
  starting with "Zwift". Service `00000001-19ca-4651-86e5-fa29dcdd09d1`
  (Click, Play) or `0xFC82` (Ride, newer firmware).
- Characteristics: `…0002` notifications (buttons, battery), `…0003` commands,
  `…0004` answers (indications).
- Handshake: write the ASCII bytes `RideOn`; the controller answers `RideOn…`
  and then sends protobuf messages with a leading type byte:
  `0x37` Click v1 (field 1 plus, 2 minus), `0x07` Play (field 1 right/left half,
  2–5 face buttons or d-pad, 7 shift paddle), `0x23` Ride and Click v2
  (field 1 is a button bitmap), `0x19` battery percent (field 2), `0x15` idle.
  In Click v1 and Play messages `0` means *pressed*; in the bitmap a cleared
  bit does. `0x2a` and `0xff` messages (device info) are ignored.
- Bitmap, verified with a Click v2: d-pad `0x1` left, `0x2` up, `0x4` right,
  `0x8` down; `0x10` A, `0x20` B, `0x40` Y, `0x80` Z; left lever `0x100`/`0x200`
  (Click v2 "−"), right lever `0x1000`/`0x2000` (Click v2 "+"). Unknown pressed
  bits appear in hex in the diagnostics and the live check.

**Buttons → actions** (`input/controller.js`). Buttons act on press, like keys:

| Button | Riding | In a menu, dialog or the start screen |
| --- | --- | --- |
| + (right lever, Play right paddle) | shift up | next element |
| − (left lever, Play left paddle) | shift down | previous element |
| Both shift buttons together | open the menu | select (click) |
| D-pad left / right | change lane | previous / next |
| D-pad up / down | power or ERG target ± | previous / next |
| A | change camera | select |
| B | close panels | close panels |
| Y | menu | menu |
| Z | take a photo | — |

A chord within 250 ms of the first button undoes that button's shift or step,
so opening the menu with a Click never leaves you a gear off. Selecting
"clicks" the focused element: buttons, checkboxes and links work; number
fields and drop-downs still need a keyboard or touch. The *Connect* buttons
are skipped, because browsers only open the Bluetooth picker from a real tap.

After pairing, the start screen shows each press live (*Press a button to
check*), and *Device diagnostics* logs every button change with its bytes.
Pairing the same controller a second time is refused, since every press
would then count twice.

**Sleep and reconnect.** Controllers sleep after a few idle minutes and drop
the connection. The client retries after 1, 2, 5, 10 and then every 30 seconds
and repeats the handshake; a button press wakes the controller. The status
next to the button and a ride notification show it, and packets appear under
*Device diagnostics* as source `zwift`.

**Click v2: the left half locks.** The left half (manufacturer data type
`0x0B`) relays the right half's presses and reports its status
(`ff 05 00 ea 05 …`, protobuf field 2). About a minute after connecting it
reports mode 1 and stops plain button messages, unless the Zwift app unlocked
it within about a day (its `ff 03 …` crypto challenges are only answered by
Zwift). OpenRadlr then reboots that half with a lone `0x18` (as
[zwiftboard](https://github.com/thomaschampagne/zwiftboard) does) and
reconnects; meanwhile and with the right half alone (type `0x0A`, never
locked), B on the right half shifts down, as in BikeControl's right-side mode.
Sending RideOn again, a 3 s RideOn keepalive, or zwiftboard's activation
sequence did not unlock it on a rider's Click v2 (macOS Chrome, 2026-10).
Both halves may be connected: `MergedControllers` merges them, so a relayed
press acts once.

**Known limits.** Zwift's encrypted mode isn't implemented: a locked left half
only comes back by rebooting. `?debug=controller` keeps every controller
packet in the diagnostics report. Junction choices (#15) will use the lane
buttons once junctions exist.

## OpenBikeControl

[OpenBikeControl](https://github.com/OpenBikeControl/openbikecontrol-protocol)
is an open protocol for cycling controllers. *Connect controller* lists
OpenBikeControl devices next to Zwift's; once connected, a device that offers
the OpenBikeControl service is used as one (`ble/controllers.js`), anything else
as a Zwift controller. Only the Bluetooth transport is used (browsers can't
use the network one).

**Protocol** (`ble/openBikeControlProtocol.js`, unit-tested with byte fixtures):

- Service `d273f680-d548-419d-b9d1-fa0472345229`; button states are
  notified on `…f681`: `0x01`, then button ID and state pairs for the buttons
  that changed (`0` released, `1` pressed, `2`–`255` analog).
- After connecting, the client writes *App Information* to `…f683` (optional
  on the device): app ID `openradlr`, the build, and the button IDs below, so a
  controller can leave out the others. Haptics are not used.

**Button IDs → buttons.** They become the same button names as a Zwift
controller's, so they act as in the table above:

| ID | OpenBikeControl action | Acts as |
| --- | --- | --- |
| `0x01` / `0x02` | Shift up / down | + / − (and both together) |
| `0x10`–`0x13` | Up, down, left, right | D-pad |
| `0x18` / `0x19` | Steer left / right | D-pad left / right |
| `0x14` | Select | select (menus only) |
| `0x15` | Back | B |
| `0x16` | Menu | Y |
| `0x24` | Screenshot | Z |
| `0x30` / `0x31` | Increase / decrease difficulty | power or ERG target ± (riding only) |
| `0x40` | Camera view | change camera (riding only) |

A controller may send several IDs for one press (BikeControl sends e.g. Shift
Up, Increase Difficulty and Select for one button, so every app finds one it
knows). IDs pressed in one message are one press, held until all of them are
released, and it acts **once**, as the first of its buttons that does
something here:

- riding: shift, then difficulty, then d-pad and steering, then select, back
  and menu (select does nothing while riding);
- riding in ERG: difficulty first, then shift (ERG holds the power, so a
  shift would do nothing); a press without difficulty still shifts as before;
- in menus: d-pad, select, back and menu, then shift, then difficulty.

So that button shifts while riding, changes the ERG target in ERG, and selects in a menu. The choice holds
until the press is released, also when the press itself opens the menu; both
shift buttons together still open the menu. Other IDs are ignored and appear in
hex in the diagnostics and the live check. Reconnecting works as for Zwift
controllers; packets appear under *Device diagnostics* as source `obc`.

## Browser support

Web Bluetooth requires a Chromium browser (Chrome, Edge) on Windows, macOS,
Android or ChromeOS and a secure context (`https://` or `http://localhost`).

## Staying connected

Devices are paired once per page load. They stay connected for as long as the
app is open, also between rides: *Back to menu* and *Reconnect* don't reload the
page.

**Drops.** When a trainer, heart rate strap, power meter or controller drops (switched off,
out of range, a controller asleep), the app connects to the same device again in
the background. It waits 1, 2, 5, 10 and then every 30 seconds, with no chooser.
A trainer that comes back takes control again and gets the last grade or ERG
target. The HUD feed says when a device drops and when it is back.

**App start.** The app remembers the last trainer, heart rate strap, power meter and up to two
controllers (`openradlr.devices` in local storage: kind, Bluetooth id, name). What
happens on the next start depends on the browser:

| Browser | On start |
| --- | --- |
| `navigator.bluetooth.getDevices()` available (Chrome with *Web Bluetooth new permissions backend*; check `chrome://flags`) | Remembered devices connect without a tap once they advertise. The status shows *Looking for KICKR CORE…*, or *Press a button on Zwift Click…* for a sleeping controller. After 2 minutes without a sign of the device, the Reconnect button appears. |
| Without `getDevices()` (most browsers today) | A **Reconnect *name*** button appears next to each device. It opens the chooser filtered to that name: one tap and a confirm. |

*Device diagnostics* logs what was remembered and whether `getDevices()` found it
(`Remembered devices: … (getDevices() found 1)`), which tells you which case
applies on a given phone.

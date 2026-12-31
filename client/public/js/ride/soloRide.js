import { Emitter } from "../util/emitter.js";
import { air_density, bike_mass, drag_area, rolling, solo_step } from "../../vendor/soloPhysics.js";
import { t } from "../i18n/i18n.js";

/**
 * A local connection for one imported route. RideSession supplies telemetry
 * every 250 ms. Advance in the sim's 50 ms steps between those readings.
 * No socket, shared world, authentication or multiplayer controls.
 */
export class SoloRide extends Emitter {
  constructor({ route, now }) {
    super();
    this.route = route;
    this.now = now;
    this.serverInfo = { server_name: t("gpx.solo") };
  }

  join({ weightKg, name, look, device, resume }) {
    this.weight = weightKg;
    this.physics = { mass_kg: bike_mass(weightKg), cda_m2: drag_area(weightKg), crr: rolling(), air_density: air_density() };
    const distance = resume?.routeId === this.route.id ? this.route.wrap(resume.distanceM) : 0;
    this.rider = { id: 1, name, look, device, route: this.route.id, distance, speed: 0, lane: Math.floor(this.route.lanes / 2), is_bot: false };
    this.last = this.now();
    this.tick = 0;
    return this.rider.id;
  }

  sendTelemetry({ power, cadence }) {
    if (!this.rider) return;
    const now = this.now();
    // A suspended tab can't backfill its missing readings with the last power.
    let elapsed = Math.min(1, now - this.last);
    this.last = now;
    const me = this.rider;
    me.power = power;
    me.cadence = cadence;
    while (!me.parked && elapsed > 1e-9) {
      const dt = Math.min(elapsed, 0.05);
      me.speed = solo_step(this.weight, me.speed, power, this.route.gradeAt(me.distance), dt);
      me.distance = this.route.wrap(me.distance + me.speed * dt);
      elapsed -= dt;
      this.tick++;
    }
    this.emit("resistance", { grade_percent: this.route.gradeAt(me.distance) });
    this.emit("state", { tick: this.tick, riders: [{ ...me }], race: { phase: "idle" }, route_riders: { humans: 1, bots: 0 } });
    if (!this.route.loop && me.distance >= this.route.length) {
      this.leave();
      this.emit("finish");
    }
  }

  pause(rest = null) {
    this.rider.parked = true;
    this.rider.rest = rest ? { spot: rest, seat: 0 } : undefined;
    this.rider.speed = 0;
  }

  resume() {
    this.rider.parked = false;
    this.rider.rest = undefined;
    this.last = this.now();
  }

  laneLeft() { this.rider.lane = Math.max(0, this.rider.lane - 1); }
  laneRight() { this.rider.lane = Math.min(this.route.lanes - 1, this.rider.lane + 1); }
  look(code) { this.rider.look = code; }
  leave() { this.rider = null; }
}

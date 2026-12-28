import { gpxToRoute } from "./gpxImport.js";

/** The converted route and its picker card share one record. Never store the source XML. */
export class GpxRoutes {
  constructor({ store, newId = () => crypto.randomUUID() }) {
    this.store = store;
    this.newId = newId;
  }

  async add(file) {
    if (file.size > 8 * 1024 * 1024) throw Object.assign(new Error("file too large"), { code: "size" });
    const name = file.name.replace(/\.gpx$/i, "").trim().slice(0, 48) || "GPX";
    const id = "gpx-" + this.newId();
    const text = await file.text();
    let converted;
    try {
      converted = gpxToRoute(text, { local: true, id, name });
    } catch (error) {
      throw Object.assign(error, { code: error.code ?? "invalid" });
    }
    const { route, report } = converted;
    const card = { id, name, length_m: report.length, elevation_gain_m: report.climb, local: true };
    await this.store.put(id, { card, route });
    return card;
  }

  async list() {
    const entries = await Promise.all((await this.store.keys()).map((key) => this.store.get(key)));
    return entries.filter(Boolean).map((entry) => entry.card);
  }

  async file(id) {
    return (await this.store.get(id))?.route ?? null;
  }

  remove(id) {
    return this.store.delete(id);
  }
}

/**
 * Riders this device doesn't want to hear from (App Store guideline 1.2): their chat
 * is hidden. Kept by name, since a rider's id is new on every ride; stored on the
 * device only. `storage` is injected (null: kept for the visit only).
 */

const STORAGE_KEY = "openradlr.blocked";

const keyOf = (name) => String(name).trim().toLocaleLowerCase();

export class Blocklist {
  /** @param {{storage?: Storage | null}} [deps] */
  constructor({ storage = globalThis.localStorage } = {}) {
    this.storage = storage;
    this.names = new Set(this.#read());
  }

  /** @param {string} name */
  has(name) {
    return this.names.has(keyOf(name));
  }

  /** @param {string} name */
  block(name) {
    this.names.add(keyOf(name));
    this.#write();
  }

  /** @param {string} name */
  unblock(name) {
    this.names.delete(keyOf(name));
    this.#write();
  }

  #read() {
    try {
      const stored = JSON.parse(this.storage?.getItem(STORAGE_KEY) ?? "[]");
      return Array.isArray(stored) ? stored.filter((name) => typeof name === "string") : [];
    } catch {
      return [];
    }
  }

  #write() {
    try {
      this.storage?.setItem(STORAGE_KEY, JSON.stringify([...this.names]));
    } catch {
      // A full or blocked storage keeps the block for this visit only.
    }
  }
}

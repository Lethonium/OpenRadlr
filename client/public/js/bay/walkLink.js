/**
 * A walker's line to the game server: joins the world on foot (`roam_join`), tells where the walker is and passes on
 * who else is there. A lost connection comes back by itself.
 */
import { ClientMessages, parseServerMessage } from "../net/protocol.js";
import { stoodStill } from "./roam.js";
import { reconnectDelay } from "../net/reconnector.js";

/** Why a server does not take a walker in; any other error (a slow start, too many messages) ends in a new try. */
const FINAL = new Set(["server_full", "unknown_route", "invalid_name", "invalid_look", "protocol_mismatch"]);

export class WalkLink {
  #socket = null;
  #attempt = 0;
  #timer = null;
  #closed = false;
  /** Sent away for standing still too long: the next step brings the walker back. */
  #away = false;
  /** The place told last. */
  #told = null;
  /** Whether the server has me in its world. */
  joined = false;

  /**
   * @param {{url: string, walker: {name: string, routeId: string, look?: string | null},
   *   onStatus: (status: "joined" | "lost" | "refused" | "away", text?: string) => void, onRiders: (riders: object[], ferryS: number | null) => void, onWalkers: (walkers: object[]) => void,
   *   createSocket?: (url: string) => WebSocket, setTimer?: Function, clearTimer?: Function}} options
   */
  constructor({ url, walker, onStatus, onRiders, onWalkers, createSocket = (u) => new WebSocket(u), setTimer = (fn, ms) => globalThis.setTimeout(fn, ms), clearTimer = (id) => globalThis.clearTimeout(id) }) {
    Object.assign(this, { url, walker, onStatus, onRiders, onWalkers, createSocket, setTimer, clearTimer });
  }

  open() {
    if (this.#closed) return;
    const socket = this.createSocket(this.url);
    this.#socket = socket;
    const mine = (run) => (event) => {
      if (socket === this.#socket && !this.#closed) run(event);
    };
    socket.addEventListener("open", mine(() => this.#send(ClientMessages.hello())));
    socket.addEventListener("message", mine((event) => this.#take(parseServerMessage(event.data))));
    socket.addEventListener("close", mine(() => {
      this.joined = false;
      if (this.#away) return;
      this.onStatus("lost");
      this.#timer = this.setTimer(() => this.open(), reconnectDelay(this.#attempt++));
    }));
  }

  #take(message) {
    switch (message?.type) {
      case "welcome":
        this.#send(ClientMessages.roamJoin(this.walker));
        break;
      case "roaming":
        this.joined = true;
        this.#attempt = 0;
        this.onStatus("joined");
        break;
      case "state":
        this.onRiders(message.riders, message.ferry ?? null);
        break;
      case "walkers":
        this.onWalkers(message.walkers);
        break;
      case "error":
        if (this.joined && message.code === "afk_timeout") {
          this.#away = true;
          this.joined = false;
          this.onStatus("away");
          break;
        }
        // Trying again at once would not help. The walk goes on alone.
        if (!this.joined && FINAL.has(message.code)) {
          this.close();
          this.onStatus("refused", message.message);
        }
        break;
      default:
    }
  }

  /** @param {{x: number, y: number, z: number, yaw: number, mode: string, speed: number}} place from roamOf() */
  roam(place) {
    if (this.#away && !stoodStill(place, this.#told)) {
      this.#away = false;
      this.open();
    }
    if (!this.joined) return;
    this.#told = place;
    this.#send(ClientMessages.roam(place));
  }

  /** Cheers a rider on; only they hear of it. */
  cheer(riderId) {
    if (this.joined) this.#send(ClientMessages.cheer(riderId));
  }

  #send(message) {
    if (this.#socket?.readyState === 1) this.#socket.send(JSON.stringify(message));
  }

  close() {
    if (this.#closed) return;
    if (this.joined) this.#send(ClientMessages.leave());
    this.#closed = true;
    this.joined = false;
    if (this.#timer !== null) this.clearTimer(this.#timer);
    this.#socket?.close();
  }
}

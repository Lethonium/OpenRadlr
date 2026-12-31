import { Emitter } from "../util/emitter.js";
import { ClientMessages, parseServerMessage } from "./protocol.js";
import { t } from "../i18n/i18n.js";
import { validTan } from "../profile/riderTan.js";
import { joinMessage } from "../profile/riderKey.js";

/**
 * One connection to a game server.
 *
 * Emits: "state", "resistance", "event", "chat", "cheer", "invite", "error", "close".
 * The WebSocket constructor is injected so tests can use a fake socket.
 */
export class GameConnection extends Emitter {
  #socket = null;
  #buddy = null;
  /** The look code set while riding (#25), sent again after a rejoin. */
  #look = null;
  riderId = null;
  serverInfo = null;
  /** Brings this rider back after a dropped connection (from `joined`, #73). */
  resumeToken = null;
  /** The server's physics for this rider (`joined.physics`, #22), `null` from an older server. */
  physics = null;
  /** The friend an invite put me next to (`joined.beside`), `null` if it wasn't used. */
  beside = null;
  /** How long the server keeps a dropped rider, in seconds (from `welcome`). */
  graceS = 0;

  /** @param {{url: string, createSocket?: (url: string) => WebSocket}} options */
  constructor({ url, createSocket = (u) => new WebSocket(u) }) {
    super();
    this.url = url;
    this.createSocket = createSocket;
  }

  /**
   * The optional buddy hint travels only on a free ride.
   * Connects, performs the hello/join handshake and resolves with the rider id. With
   * `sign` (the rider key's), the join carries the welcome challenge signed with it. `look` (#25), when given, follows
   * every `joined`, a rejoin's too.
   * @param {{name: string, weightKg: number, publicKey?: string, sign?: (message: string) => Promise<string | null>, look?: string | null, tan?: number}} profile
   */
  join(profile, buddy = null) {
    this.#buddy = buddy;
    return new Promise((resolve, reject) => {
      const socket = this.createSocket(this.url);
      this.#socket = socket;
      let joined = false;

      socket.addEventListener("open", () => this.#send(ClientMessages.hello()));
      socket.addEventListener("message", (event) => {
        const message = parseServerMessage(event.data);
        if (!message) return;
        switch (message.type) {
          case "welcome":
            this.serverInfo = message;
            this.graceS = message.grace_s ?? 0;
            this.#sendJoin(profile, message.challenge);
            break;
          case "joined": {
            const rejoined = joined;
            joined = true;
            this.riderId = message.rider_id;
            this.resumeToken = message.resume_token ?? null;
            this.physics = message.physics ?? null;
            if (!rejoined) this.beside = message.beside ?? null;
            if (this.#look ?? profile.look) this.#send(ClientMessages.look(this.#look ?? profile.look));
            resolve(message.rider_id);
            if (rejoined) this.emit("rejoined", message);
            break;
          }
          case "error":
            if (!joined) reject(Object.assign(new Error(`${message.code}: ${message.message}`), { code: message.code, serverMessage: message.message }));
            this.emit("error", message);
            break;
          default:
            this.emit(message.type, message);
        }
      });
      socket.addEventListener("close", () => {
        if (!joined) reject(new Error(t("net.closedBeforeJoin")));
        this.emit("close");
      });
      socket.addEventListener("error", () => {
        if (!joined) reject(new Error(t("net.cannotConnect", { url: this.url })));
      });
    });
  }

  /** Sends `join`, signed when the server sent a challenge and the rider can sign. */
  #sendJoin({ sign, ...profile }, challenge) {
    const send = (fields) => {
      const join = ClientMessages.join(fields);
      if (validTan(profile.tan)) join.tan = profile.tan;
      this.#send(join);
    };
    if (!challenge || !profile.publicKey || typeof sign !== "function") return send(profile);
    sign(joinMessage(challenge))
      .catch(() => null)
      .then((signature) => send({ ...profile, signature }));
  }

  sendTelemetry(reading) {
    this.#send(ClientMessages.telemetry(reading));
  }

  laneLeft() {
    this.#send(ClientMessages.laneLeft());
  }

  laneRight() {
    this.#send(ClientMessages.laneRight());
  }

  invite(blocked) {
    this.#send(ClientMessages.invite(blocked));
  }

  joinRace() {
    this.#send(ClientMessages.joinRace());
  }

  leaveRace() {
    this.#send(ClientMessages.leaveRace());
  }

  joinEvent(id, team, category) {
    this.#send(ClientMessages.joinEvent(id, team, category));
  }

  leaveEvent() {
    this.#send(ClientMessages.leaveEvent());
  }

  createVehicle(options) {
    this.#send(ClientMessages.createVehicle(options));
  }

  boardVehicle(code) {
    this.#send(ClientMessages.boardVehicle(code));
  }

  leaveVehicle() {
    this.#send(ClientMessages.leaveVehicle());
  }

  /** Sends a changed look code (#25) now and after every rejoin. */
  look(code) {
    this.#look = code;
    if (code) this.#send(ClientMessages.look(code));
  }

  /** Tells the server which café workout exercise is under way (`null`: none). */
  workout(exercise, side = null) {
    this.#send(ClientMessages.workout(exercise, side));
  }

  /** Parks the rider for a pause (#89). @param {string | null} rest the rest spot of a break (#335); without one a resting rider gets up */
  pause(rest = null) {
    this.#send(ClientMessages.pause(rest));
  }

  resume() {
    this.#send(ClientMessages.resume());
  }

  /** Tells the server the rider is still there after an AFK warning. */
  stay() {
    this.#send(ClientMessages.stay());
  }

  /** Picks the road for the next junction (`null`: stay on the route). */
  turn(edge) {
    this.#send(ClientMessages.turn(edge));
  }

  startRace(laps) {
    this.#send(ClientMessages.startRace(laps));
  }

  chat(text) {
    if (text.trim()) this.#send(ClientMessages.chat(text));
  }

  /** Cheers for another rider; only that rider hears of it. */
  cheer(riderId) {
    this.#send(ClientMessages.cheer(riderId));
  }

  /** Reports another rider to the server's operator (no reply). */
  report(riderId, reason) {
    this.#send(ClientMessages.report(riderId, reason));
  }

  /** Reports somebody on foot. */
  reportWalker(walkerId, reason) {
    this.#send(ClientMessages.reportWalker(walkerId, reason));
  }

  /** Sends opaque display data for the paired second screens. */
  sendDisplay(data) {
    this.#send(ClientMessages.display(data));
  }

  close() {
    this.#socket?.close();
  }

  /** Leaves on purpose (no grace period), then closes. */
  leave() {
    this.#send(ClientMessages.leave());
    this.close();
  }

  #send(message) {
    const OPEN = 1;
    if (message.type === "join" && this.#buddy) message.buddy = this.#buddy;
    if (this.#socket?.readyState === OPEN) this.#socket.send(JSON.stringify(message));
  }
}

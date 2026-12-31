/**
 * The account card's state (ADR 0032): signed out → code sent → signed in, plus
 * passkeys and saving the active rider. Pure apart from its injected
 * collaborators; the view renders `state` on every `onChange`.
 *
 * Signing in on purpose saves the active rider: the button that leads here says
 * "Save your progress". A rider of this device that another account signed in
 * for is saved only when asked.
 */

const ERRORS = {
  wrong_code: "account.error.wrongCode",
  code_expired: "account.error.codeExpired",
  too_many_requests: "account.error.tooMany",
  mail_failed: "account.error.mail",
  bad_email: "account.error.badEmail",
  offline: "account.error.offline",
  passkey_refused: "account.error.passkeyRefused",
  unsupported: "account.error.passkeyUnsupported",
  passkey_exists: "account.error.passkeyExists",
  no_key: "account.error.noKey",
  bad_name: "account.error.tokenBadName",
  no_scopes: "account.error.tokenNoScopes",
  unknown_scope: "account.error.tokenBadScope",
  too_many_tokens: "account.error.tokenTooMany",
};

/** The scopes a token may be created with, in the order the UI lists them. */
export const TOKEN_SCOPES = ["read", "workouts:write"];

const tokenNameOk = (name) => {
  const chars = [...name];
  if (chars.length < 1 || chars.length > 60) return false;
  return chars.every((char) => {
    const cp = char.codePointAt(0);
    if (cp <= 0x1f || cp === 0x7f) return false;
    if (cp === 0x061c || cp === 0x200e || cp === 0x200f) return false;
    if (cp >= 0x202a && cp <= 0x202e) return false;
    if (cp >= 0x2066 && cp <= 0x2069) return false;
    return true;
  });
};

/** The token fields of a signed-out state: no list and, above all, no secret kept in memory. */
const signedOutTokens = () => ({
  tokens: [],
  tokensAvailable: false,
  tokensBusy: false,
  tokenSecret: null,
  tokenError: null,
});

/**
 * The version of the wording a rider consents to when backing up their heart rate
 * ("account.heartRate" and its detail). Change it whenever that wording changes.
 */
export const HEART_RATE_TERMS = "hr-1";

/** The text key for a failure. */
export const errorKey = (error) => ERRORS[error?.code ?? error?.message] ?? "account.error.generic";

/** The user closed the browser's passkey dialog: nothing to report. */
const cancelled = (error) => error?.name === "NotAllowedError" || error?.name === "AbortError";

export class AccountFlow {
  /**
   * @param {{
   *   client: import("../net/account.js").AccountClient,
   *   backup: () => import("./backup.js").Backup,
   *   rider: () => Promise<{name: string, publicKey: string | null}> | {name: string, publicKey: string | null},
   *   passkeys: {available: boolean, create?: Function, get?: Function},
   *   lang: () => string,
   *   onChange?: (state: object) => void,
   * }} deps
   */
  constructor({ client, backup, rider, passkeys, lang, onChange = () => {} }) {
    Object.assign(this, { client, backup, rider, passkeys, lang, onChange });
    this.state = {
      phase: "loading",
      email: "",
      sends: 0,
      me: null,
      linked: false,
      heartRate: false,
      created: false,
      busy: false,
      error: null,
      backup: null,
      tokens: [],
      tokensAvailable: false,
      tokensBusy: false,
      tokenSecret: null,
      tokenError: null,
    };
  }

  #set(patch) {
    this.state = { ...this.state, ...patch };
    this.onChange(this.state);
  }

  /** Runs `act` as the one busy step; a failure becomes the state's error. */
  async #step(act) {
    this.#set({ busy: true, error: null });
    try {
      await act();
      this.#set({ busy: false });
    } catch (error) {
      this.#set({ busy: false, error: cancelled(error) ? null : errorKey(error) });
    }
  }

  #signedIn(me, patch = {}) {
    const backup = this.backup();
    const linked = backup.linkedTo(me);
    // The account holds the consent; this device mirrors it, so a choice made elsewhere applies here too.
    const heartRate = linked && Boolean(me.riders.find((rider) => rider.rider_id === backup.riderId())?.heart_rate);
    if (linked) backup.setHeartRate(heartRate);
    this.#set({ phase: "signedIn", me, linked, heartRate, ...patch });
  }

  /**
   * Reads the account; call it on start. Unreachable is not signed out: a signed-in rider
   * stays signed in, and a first read that fails leaves the phase "offline" (nothing offered).
   */
  async refresh() {
    await this.#step(async () => {
      try {
        const me = await this.client.me();
        if (me) {
          this.#signedIn(me);
          await this.#loadTokens({ clearError: true });
        } else {
          this.#set({ phase: this.state.phase === "codeSent" ? "codeSent" : "signedOut", me: null, linked: false, ...signedOutTokens() });
        }
      } catch (error) {
        if (this.state.phase === "loading") this.#set({ phase: "offline" });
        throw error;
      }
    });
  }

  /** The active rider changed: is the new one saved in the signed-in account? */
  riderChanged() {
    if (this.state.phase === "signedIn") this.#signedIn(this.state.me, { backup: null, error: null });
    else this.#set({ error: null });
  }

  async sendCode(email) {
    const address = String(email ?? "").trim();
    if (!address.includes("@")) {
      this.#set({ error: "account.error.badEmail" });
      return;
    }
    await this.#step(async () => {
      await this.client.startEmail(address, this.lang());
      const sends = address === this.state.email ? this.state.sends + 1 : 1;
      this.#set({ phase: "codeSent", email: address, sends });
    });
  }

  /** Another code to the same address (the first may be lost or expired). */
  async resend() {
    await this.sendCode(this.state.email);
  }

  /** Back from the code to the address. */
  changeEmail() {
    this.#set({ phase: "signedOut", error: null });
  }

  async verify(code) {
    // A code is used up by its first check: a second submit (Enter after the sixth digit) waits for none.
    if (this.state.busy) return;
    await this.#step(async () => {
      const me = await this.client.verifyEmail(this.state.email, String(code ?? "").trim());
      this.#set({ created: Boolean(me?.created) });
      await this.#afterSignIn(me);
    });
  }

  async passkeySignIn() {
    await this.#step(async () => {
      const options = await this.client.passkeyLoginOptions();
      const body = await this.passkeys.get(options);
      const me = await this.client.passkeyLogin(body);
      await this.#afterSignIn(me);
    });
  }

  /**
   * Signed in on purpose: save the active rider, unless it is saved already, here or in
   * another account (moving it would take its backups along: that is only done when asked).
   */
  async #afterSignIn(me) {
    this.#signedIn(me);
    if (!this.state.linked && !this.backup().riderId()) await this.#link();
    await this.#loadTokens({ clearError: true });
  }

  async #link() {
    // One rider from start to end, even if the active rider changes meanwhile.
    const backup = this.backup();
    const rider = this.rider();
    await backup.link(await rider);
    const me = await this.client.me();
    this.#signedIn(me);
    await this.#runBackup(backup);
  }

  async #runBackup(backup = this.backup(), options = undefined) {
    this.#set({ backup: { running: true } });
    const result = await backup.run(options);
    this.#set({ backup: { running: false, ...result } });
  }

  /** Saves the active rider to the signed-in account. */
  async saveRider() {
    await this.#step(() => this.#link());
  }

  /** A backup now (after a ride, on start); silent, and only for a saved rider. */
  async backupNow() {
    if (this.state.phase !== "signedIn" || !this.state.linked) return;
    await this.#runBackup();
  }

  /** The rider consents to backing up their heart rate: recorded first, then every ride goes again with it. */
  async allowHeartRate() {
    await this.#step(async () => {
      const backup = this.backup();
      await this.client.allowHeartRate(backup.riderId(), HEART_RATE_TERMS);
      this.#signedIn(await this.client.me());
      await this.#runBackup(backup, { all: true });
    });
  }

  /** Withdraws the consent: this device stops sending heart rate at once, then the account deletes what it holds. */
  async withdrawHeartRate() {
    await this.#step(async () => {
      const backup = this.backup();
      backup.setHeartRate(false);
      // Keep the last confirmed choice visible until the server confirms the withdrawal.
      const id = backup.riderId();
      await this.client.withdrawHeartRate(id);
      const me = this.state.me;
      if (me) this.#signedIn({ ...me, riders: me.riders.map((rider) => rider.rider_id === id ? { ...rider, heart_rate: false } : rider) });
    });
  }

  async addPasskey(name) {
    await this.#step(async () => {
      const options = await this.client.passkeyRegisterOptions();
      const body = await this.passkeys.create(options, { name });
      // The notice mail about the new passkey is written in the rider's language.
      this.#signedIn(await this.client.passkeyRegister({ ...body, lang: this.lang() }));
    });
  }

  async removePasskey(id) {
    await this.#step(async () => {
      await this.client.deletePasskey(id);
      this.#signedIn(await this.client.me());
    });
  }

  /** Loads the account's tokens. An older server without the endpoints hides the section. */
  async #loadTokens({ clearError = false } = {}) {
    try {
      const tokens = await this.client.tokens();
      this.#set({ tokens, tokensAvailable: true, ...(clearError ? { tokenError: null } : {}) });
    } catch (error) {
      if (error?.status === 404 || error?.status === 405) this.#set({ tokensAvailable: false, tokens: [], tokenSecret: null, tokenError: null });
      else this.#set({ tokenError: errorKey(error) });
    }
  }

  /** Runs a token change; unlike the account card's step, failures stay in the token section. */
  async #tokenStep(act) {
    if (this.state.tokensBusy) return;
    this.#set({ tokensBusy: true, tokenError: null });
    try {
      await act();
      this.#set({ tokensBusy: false });
    } catch (error) {
      this.#set({ tokensBusy: false, tokenError: errorKey(error) });
      // The request may have reached the server: list what it holds now, without hiding the error.
      if (!error?.status || error.status >= 500) await this.#loadTokens();
    }
  }

  /** Creates a token from the form; the plaintext is kept only until the rider dismisses it. */
  async createToken(name, scopes) {
    if (this.state.tokensBusy) return;
    const clean = String(name ?? "").trim();
    if (!tokenNameOk(clean)) {
      this.#set({ tokenError: "account.error.tokenBadName" });
      return;
    }
    const wanted = [...new Set(scopes ?? [])].filter((scope) => TOKEN_SCOPES.includes(scope));
    if (!wanted.length) {
      this.#set({ tokenError: "account.error.tokenNoScopes" });
      return;
    }
    await this.#tokenStep(async () => {
      const created = await this.client.createToken(clean, wanted);
      const { secret, ...info } = created;
      const token = { ...info, secret };
      this.#set({ tokens: [info, ...this.state.tokens], tokenSecret: token });
    });
  }

  /** Drops the one-time secret from memory once the rider has copied it. */
  dismissTokenSecret() {
    this.#set({ tokenSecret: null });
  }

  /** Revokes one token; it stops working right away. */
  async revokeToken(id) {
    await this.#tokenStep(async () => {
      try {
        await this.client.revokeToken(id);
      } catch (error) {
        if (error?.status !== 404) throw error;
      }
      const tokenSecret = this.state.tokenSecret?.id === id ? null : this.state.tokenSecret;
      this.#set({ tokens: this.state.tokens.filter((token) => token.id !== id), tokenSecret });
    });
  }

  async signOut() {
    await this.#step(async () => {
      await this.client.logout();
      this.#set({ phase: "signedOut", me: null, linked: false, created: false, backup: null, ...signedOutTokens() });
    });
  }

  async deleteAccount() {
    await this.#step(async () => {
      await this.client.deleteAccount(this.lang());
      this.backup().forget();
      this.#set({ phase: "signedOut", me: null, linked: false, created: false, backup: null, ...signedOutTokens() });
    });
  }
}

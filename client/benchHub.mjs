/**
 * The bench relay's state (see `benchRelay.mjs`): the devices with an open bench page, the commands waiting for each,
 * and the reports they sent back. No I/O: the relay hands the waits to its long polls.
 */

/** What a page's wait ends with when another page under the same name takes it over (the relay answers 409). */
export const TAKEN_OVER = Object.freeze({ takenOver: true });

/** @param {{now?: () => number}} [options] */
export function createBenchHub({ now = Date.now } = {}) {
  const devices = new Map();
  const queues = new Map();
  const nextWaiters = new Map();
  const results = new Map();
  const resultWaiters = new Map();
  let count = 0;

  const device = (name) => {
    if (!devices.has(name)) devices.set(name, { name, seen: 0, info: null, state: "idle", command: null, progress: null });
    return devices.get(name);
  };

  /** Hands `command` to the device's page waiting now, else puts it in the device's queue (`first`: at its head). */
  const deliver = (command, { first = false } = {}) => {
    const name = command.device;
    const waiter = nextWaiters.get(name);
    if (waiter) {
      nextWaiters.delete(name);
      waiter.resolve(command);
      return;
    }
    if (!queues.has(name)) queues.set(name, []);
    if (first) queues.get(name).unshift(command);
    else queues.get(name).push(command);
  };

  return {
    /** Queues `spec` (`{mode, from?, upTo?, ref?, query?}`) for the device `name`; its id. */
    command(name, spec) {
      count += 1;
      const command = { ...spec, id: `${now().toString(36)}-${count}`, device: name };
      deliver(command);
      return command.id;
    },
    /** Gives back a command `next` handed to a page that had gone before it got it: the device's next wait gets it. */
    requeue(command) {
      deliver(command, { first: true });
    },
    /**
     * The next command for the device `name` (`info`: what it says about itself): at once if one waits, else when one
     * comes; `cancel` gives up the wait (null to the promise), and another page asking under the name ends it with
     * `TAKEN_OVER`.
     */
    next(name, info = null) {
      const entry = device(name);
      entry.seen = now();
      if (info) entry.info = info;
      entry.state = "idle";
      entry.command = null;
      const queued = queues.get(name)?.shift();
      if (queued) return { promise: Promise.resolve(queued), cancel() {} };
      // A second page under the same name takes over: the first one's wait ends, and it waits a while before asking again.
      nextWaiters.get(name)?.resolve(TAKEN_OVER);
      const waiter = {};
      const promise = new Promise((resolve) => (waiter.resolve = resolve));
      nextWaiters.set(name, waiter);
      return {
        promise,
        cancel() {
          if (nextWaiters.get(name) === waiter) nextWaiters.delete(name);
          waiter.resolve(null);
        },
      };
    },
    /** The device `name` is running command `id`, now at `label`. */
    progress(name, id, label) {
      const entry = device(name);
      Object.assign(entry, { seen: now(), state: "running", command: id, progress: label });
    },
    /** Command `id`'s report (`{device, text, json?, log?}`). */
    report(id, payload) {
      const result = { id, at: now(), ...payload };
      results.set(id, result);
      if (payload.device) Object.assign(device(payload.device), { seen: now(), state: "idle", command: null, progress: null });
      for (const waiter of resultWaiters.get(id) ?? []) waiter.resolve(result);
      resultWaiters.delete(id);
      return result;
    },
    /** Command `id`'s report, at once if it came, else when it comes; `cancel` gives up the wait (null). */
    result(id) {
      if (results.has(id)) return { promise: Promise.resolve(results.get(id)), cancel() {} };
      const waiter = {};
      const promise = new Promise((resolve) => (waiter.resolve = resolve));
      if (!resultWaiters.has(id)) resultWaiters.set(id, []);
      resultWaiters.get(id).push(waiter);
      return {
        promise,
        cancel() {
          resultWaiters.set(id, (resultWaiters.get(id) ?? []).filter((w) => w !== waiter));
          waiter.resolve(null);
        },
      };
    },
    /** The devices seen, with how long ago (ms) and what each is doing, and the commands still queued. */
    list() {
      return [...devices.values()].map((entry) => ({
        ...entry,
        agoMs: now() - entry.seen,
        queued: (queues.get(entry.name) ?? []).map((c) => c.id),
      }));
    },
  };
}

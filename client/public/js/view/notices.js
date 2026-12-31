/**
 * A notice during the ride that asks something (a junction, a race, an event, a rest spot) and that riders can
 * minimize (#339): its card shrinks to a pill in the status row, and a tap on the pill opens it again.
 *
 * It stays small for this one junction, race or event only. The elements are injected; what is in the card is up to
 * the caller.
 */
export class Notice {
  #box;
  #pill;
  #id = null;
  #small = false;

  /** @param {{box: HTMLElement, minimize: HTMLElement, pill: HTMLElement}} parts the card, its button and the pill */
  constructor({ box, minimize, pill }) {
    this.#box = box;
    this.#pill = pill;
    minimize.addEventListener("click", (event) => this.#set(true, pill, event));
    pill.addEventListener("click", (event) => this.#set(false, minimize, event));
  }

  /**
   * @param {string | null} id what it is about; null when there is nothing to ask
   * @param {string} [text] the pill's text
   * @returns {boolean} whether the card is open
   */
  show(id, text = "") {
    if (id !== this.#id) this.#small = false;
    this.#id = id;
    if (this.#pill.textContent !== text) this.#pill.textContent = text;
    this.#render();
    return id !== null && !this.#small;
  }

  #set(small, next, event) {
    this.#small = small;
    this.#render();
    // Only the keyboard's click (detail 0) takes the focus along: after a tap, Space still pauses the ride.
    if (event.detail === 0) next.focus();
  }

  #render() {
    this.#box.hidden = this.#id === null || this.#small;
    this.#pill.hidden = this.#id === null || !this.#small;
  }
}

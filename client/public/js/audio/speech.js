/**
 * Speech output of the browser. Without speech synthesis (some app web views) `available` is
 * false and nothing is said.
 *
 * @param {{synthesis?: SpeechSynthesis, Utterance?: typeof SpeechSynthesisUtterance, locale: () => string,
 *   settings: () => {muted: boolean, master: number}}} browser
 */
export function createSpeech({ synthesis, Utterance, locale, settings }) {
  const available = Boolean(synthesis && Utterance);

  function speak(text, volume) {
    const utterance = new Utterance(text);
    utterance.lang = locale();
    utterance.volume = volume;
    synthesis.speak(utterance);
  }

  const silent = () => !available || settings().muted || !settings().master;

  return {
    available,
    /** Says it after what is being said; a minor text is dropped instead of waiting. */
    say(text, { minor = false } = {}) {
      if (silent() || (minor && (synthesis.speaking || synthesis.pending))) return;
      speak(text, settings().master / 100);
    },
    /** Says it now, instead of anything still being said. */
    interrupt(text) {
      if (silent()) return;
      synthesis.cancel();
      speak(text, settings().master / 100);
    },
    /** iOS only speaks later on if the first utterance came from a tap. */
    unlock() {
      if (available) speak("", 0);
    },
    stop() {
      synthesis?.cancel();
    },
  };
}

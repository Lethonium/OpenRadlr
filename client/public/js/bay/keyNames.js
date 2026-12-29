/** Where French keyboards print other letters: the walk's keys go by their place (`event.code`), not by their letter. */
const AZERTY = Object.freeze({ W: "Z", A: "Q", Q: "A", Z: "W" });
const usesAzerty = (language = "") => /^fr(?!-(CA|CH))/i.test(language);

/**
 * How this keyboard labels the keys the hints name by their place on a US one. Chrome tells the layout; elsewhere the
 * language has to do.
 * @param {{keyboard?: {getLayoutMap: () => Promise<Map<string, string>>}, languages?: readonly string[]}} [device]
 * @returns {Promise<(key: string) => string>}
 */
export async function keyNames({ keyboard, languages = [] } = globalThis.navigator ?? {}) {
  const layout = await keyboard?.getLayoutMap?.().catch(() => null);
  const letters = !layout && usesAzerty(languages[0]) ? AZERTY : {};
  return (key) => (key.length > 1 ? key : (layout?.get(`Key${key}`)?.toUpperCase() ?? letters[key] ?? key)); // i18n-ok: a key code
}

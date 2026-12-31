/** What every film recording sends its frames through (bench/filmRun.js, bay/bayFilm.js). */

/** Bytes as base64, for a report. */
export const base64 = (bytes) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(new Blob([bytes]));
  });

/** An encoder for `config` whose output is collected; `finish()` flushes it and gives the Annex B bytes. */
export function collectingEncoder(config) {
  const chunks = [];
  let failure = null;
  const encoder = new VideoEncoder({
    output: (chunk) => {
      const bytes = new Uint8Array(chunk.byteLength);
      chunk.copyTo(bytes);
      chunks.push(bytes);
    },
    error: (error) => (failure = error),
  });
  encoder.configure(config);
  return {
    encode(frame, keyFrame) {
      if (failure) throw failure;
      encoder.encode(frame, { keyFrame });
    },
    async finish() {
      await encoder.flush();
      encoder.close();
      if (failure) throw failure;
      const out = new Uint8Array(chunks.reduce((sum, c) => sum + c.length, 0));
      let at = 0;
      for (const c of chunks) {
        out.set(c, at);
        at += c.length;
      }
      return out;
    },
  };
}

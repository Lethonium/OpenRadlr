/**
 * Riders' jersey colours for the 3D views: colour codes as tints, bots in their team's kit. Small on purpose: the
 * Video view's overlay (video/overlay.js) uses it without loading View3D.
 */
import { TEAM_KITS, botKit } from "../view/botKits.js";

export function hexToRgb(hex) {
  const value = hex.trim().replace("#", "");
  const full = value.length === 3 ? [...value].map((c) => c + c).join("") : value;
  const n = Number.parseInt(full, 16);
  if (!Number.isFinite(n) || full.length !== 6) return [0.6, 0.6, 0.6];
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/** A colour code's sRGB tint as the linear colour the world scene's rider layer takes. */
export function linearOf(tint) {
  return tint.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
}

/** Bot teams' kit colours as tints (#64). */
const KIT_TINTS = new Map(Object.entries(TEAM_KITS).map(([team, hex]) => [team, hexToRgb(hex)]));

/** A bot's jersey: its team's kit, else the bot grey. */
export function botTint(rider, tints) {
  return (botKit(rider) && KIT_TINTS.get(rider.team)) || tints.bot;
}

/**
 * The "ride with me" link: this server's address with the route and a short code.
 * The code starts a friend beside the rider who shared it, while that rider rides
 * (docs/protocol.md, Invite links).
 */

const ROUTE = "ride";
const CODE = "invite";

/** @param {{href: string, routeId: string, code: string}} link `href`: this page's address */
export function inviteUrl({ href, routeId, code }) {
  const url = new URL(href);
  url.search = new URLSearchParams({ [ROUTE]: routeId, [CODE]: code }).toString();
  url.hash = "";
  return url.href;
}

/** @param {string} search `location.search` @returns {{routeId: string, code: string} | null} */
export function readInvite(search) {
  const params = new URLSearchParams(search);
  const routeId = params.get(ROUTE);
  const code = params.get(CODE)?.trim().toUpperCase() ?? "";
  return routeId && /^[A-Z0-9]{4,12}$/.test(code) ? { routeId, code } : null;
}

/** The page's address once the invite is used, so a reload doesn't use it again. */
export function withoutInvite(href) {
  const url = new URL(href);
  url.searchParams.delete(ROUTE);
  url.searchParams.delete(CODE);
  return url.href;
}

/**
 * Hands the link on: the share sheet on a phone or tablet, else the clipboard.
 * @param {string} url
 * @param {{navigator: Navigator, touch: boolean, title: string}} deps
 * @returns {Promise<"shared" | "copied" | "shown">} "shown": neither works here (a page
 *   without https has no clipboard), so the rider copies the link by hand
 */
export async function shareInvite(url, { navigator, touch, title }) {
  if (touch && navigator.share) {
    try {
      await navigator.share({ title, url });
      return "shared";
    } catch (error) {
      // Closed by the rider: nothing to add. Anything else: copy it instead.
      if (error.name === "AbortError") return "shown";
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    return "copied";
  } catch {
    return "shown";
  }
}

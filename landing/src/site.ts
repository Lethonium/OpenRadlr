// Links and names used across the landing page. Build-time environment
// variables override them (see landing/README.md), so a self-hoster can build
// the page for their own domains.

const env = import.meta.env;

export const site = {
  name: "OpenRadlr",
  url: env.PUBLIC_SITE_URL || "https://openradlr.com",
  appUrl: env.PUBLIC_APP_URL || "https://app.openradlr.com",
  githubUrl: "https://github.com/Lethonium/OpenRadlr",
  googlePlayUrl: "https://play.google.com/store/apps/details?id=com.openradlr.app",
  // Operator-provided invite; empty means the page links GitHub only.
  discordUrl: env.PUBLIC_DISCORD_URL || "",
  // The operator's privacy policy and imprint (legal notice), linked in the
  // footer. E.g. a page generated with online-impressum.de; empty = no link,
  // so every self-hoster provides their own.
  privacyUrl: env.PUBLIC_PRIVACY_URL || "",
  imprintUrl: env.PUBLIC_IMPRINT_URL || "",
  // The directory that lists OpenRadlr; empty = no "Listed on" link in the footer.
  smartTrainerAppsUrl: env.PUBLIC_SMARTTRAINERAPPS_URL ?? "https://smarttrainerapps.com/apps/openradlr/",
  // Cookie-free Plausible, as in the app. Unset = no analytics script at all.
  plausibleDomain: env.PUBLIC_PLAUSIBLE_DOMAIN || "",
  plausibleScript: env.PUBLIC_PLAUSIBLE_SCRIPT || "https://plausible.io/js/script.js",
  description:
    "Free, open-source indoor cycling in your browser or on Android. Connect your smart trainer and ride a 3D island with friends and bots.",
};

/** The app's address without the scheme, for button captions. */
export const appHost = site.appUrl.replace(/^https?:\/\//, "").replace(/\/$/, "");

/** The app's address; non-English pages ask the app for their language (`?lang=de`). */
export function appLink(lang: string): string {
  if (lang === "en") return site.appUrl;
  const url = new URL(site.appUrl);
  url.searchParams.set("lang", lang);
  return url.href;
}

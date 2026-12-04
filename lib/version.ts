/**
 * Which build is running: the release (package.json, a git tag vX.Y.Z and a GitHub
 * Release with its notes) and the commit it was built from. Set at build time by
 * next.config.ts. Shown on the sign-in pages and in Paramètres, so a problem can be
 * tied to an exact version (an installed app may run one update behind).
 */
export const APP_VERSION = process.env.APP_VERSION ?? "";
export const APP_COMMIT = process.env.APP_COMMIT ?? "";

/** « Version 0.2.0 · 3fb2f69 » (without the commit when it is unknown). */
export const VERSION_LABEL = `Version ${APP_VERSION}${APP_COMMIT ? ` · ${APP_COMMIT}` : ""}`;

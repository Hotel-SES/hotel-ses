export const APP_VERSION = process.env.APP_VERSION ?? "";
export const APP_COMMIT = process.env.APP_COMMIT ?? "";

export const VERSION_LABEL = `Version ${APP_VERSION}${APP_COMMIT ? ` · ${APP_COMMIT}` : ""}`;

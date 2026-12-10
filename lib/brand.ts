import brand from "./brand.json";

/**
 * The product's name and one-line description: the one place to change them.
 * lib/brand.json is also read by scripts/generate_pwa_assets.js (the iOS launch screens).
 */
export const APP_NAME: string = brand.name;
export const APP_DESCRIPTION: string = brand.description;

/** A browser tab's title outside the root layout's template: « Page introuvable · Maho ». */
export const pageTitle = (page: string) => `${page} · ${APP_NAME}`;

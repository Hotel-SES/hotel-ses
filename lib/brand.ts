/** The product's name and one-line description: the one place to change them. */
export const APP_NAME = "Maho";
/** For search results, link previews and the installed app: « Hôtel Méditerranée : … Propulsé par Maho. » */
export const appDescription = (hotelName: string) =>
  `${hotelName} : les opérations de l’hôtel au même endroit (chambres, demandes, personnel, messages et réunions). Propulsé par ${APP_NAME}.`;

/** A browser tab's title outside the root layout's template, after the hotel's name (the product's when unknown): « Page introuvable · Hôtel Méditerranée ». */
export const pageTitle = (page: string, hotelName: string = APP_NAME) => `${page} · ${hotelName}`;

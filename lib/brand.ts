export const APP_NAME = "MAHO";
export const appDescription = (hotelName: string) =>
  `${hotelName} : les opérations de l’hôtel au même endroit (chambres, requêtes, personnel, messages et réunions). Propulsé par ${APP_NAME}.`;

export const pageTitle = (page: string, hotelName: string = APP_NAME) => `${page} · ${hotelName}`;

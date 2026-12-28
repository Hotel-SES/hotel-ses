export const THEME_STORAGE_KEY = "ses-theme";
export const LIGHT_QUERY = "(prefers-color-scheme: light)";

export const THEME_INIT_SCRIPT = `(function(){try{var p=localStorage.getItem("${THEME_STORAGE_KEY}");var t=p==="light"||p==="dark"?p:(window.matchMedia("${LIGHT_QUERY}").matches?"light":"dark");document.documentElement.setAttribute("data-theme",t);}catch(e){}})();`;

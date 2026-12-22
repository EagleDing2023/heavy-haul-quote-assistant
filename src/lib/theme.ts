/** Where the browser remembers "light" or "dark". With nothing saved, the app is dark. */
export const THEME_KEY = "quote-assistant-theme";

/** Runs before the first paint, so a light page never flashes dark. */
export const THEME_SCRIPT = `try{if(localStorage.getItem("${THEME_KEY}")==="light")document.documentElement.dataset.theme="light"}catch{}`;

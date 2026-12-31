// CodeMirror (editor) themes, loaded when chosen. style.css used to @import all 56 of them, about
// 150 KB of CSS parsed on every load for the one in use. A theme name can hold several classes
// ("solarized dark" -> cm-s-solarized cm-s-dark, "🟨 amber-terminal"): each word that names a file
// in codemirror/theme is loaded once. The terminal themes live in retro-terminal-theme.css (always loaded).
const files = import.meta.glob("/node_modules/codemirror/theme/*.css");
const loading = new Map();

export function loadCmTheme(theme) {
  const jobs = String(theme || "")
    .split(/\s+/)
    .map((word) => `/node_modules/codemirror/theme/${word}.css`)
    .filter((key) => files[key])
    .map((key) => {
      if (!loading.has(key)) loading.set(key, files[key]().catch((e) => { loading.delete(key); throw e; }));
      return loading.get(key);
    });
  return Promise.all(jobs);
}

// Set the theme on each editor once its CSS is in (no flash of the unstyled editor).
export function applyCmTheme(theme, ...editors) {
  return loadCmTheme(theme)
    .catch((e) => console.warn("editor theme not loaded:", theme, e))
    .then(() => editors.forEach((ed) => ed && ed.setOption("theme", theme)));
}

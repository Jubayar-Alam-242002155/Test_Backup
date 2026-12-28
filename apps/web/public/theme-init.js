// Sets the light/dark class before React loads, so the page never flashes the wrong theme.
// Keep in sync with src/lib/theme.ts (same storage key and values: "light" | "dark" | "system").
(function () {
  try {
    var t = localStorage.getItem('gitvault-theme');
    var dark = t === 'dark' || (t !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.classList.toggle('dark', dark);
    document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
  } catch (e) { /* storage blocked: the CSS falls back to light */ }
})();

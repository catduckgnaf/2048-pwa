// Classic (non module) script loaded in <head> so a saved theme choice is
// applied before first paint and the page never flashes the wrong colors.
(function () {
  try {
    var theme = localStorage.getItem('2048pwa:v1:theme');
    if (theme === 'light' || theme === 'dark') {
      document.documentElement.setAttribute('data-theme', theme);
    }
  } catch (e) {
    // Storage blocked: fall back to the system color scheme.
  }
})();

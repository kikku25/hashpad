(function () {
  try {
    var saved = localStorage.getItem('hashpad-theme');
    if (saved === 'light' || saved === 'dark') {
      document.documentElement.dataset.theme = saved;
      return;
    }
  } catch (_err) {
    // Ignore storage access errors in restricted/private contexts.
  }
  if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
    document.documentElement.dataset.theme = 'dark';
  }
})();

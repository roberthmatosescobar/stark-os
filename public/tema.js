// Tema antes de pintar (sin parpadeo): la misma regla que src/lib/tema.ts. Archivo aparte por la CSP (sin scripts en línea).
(function () {
  var p = 'auto';
  try { p = localStorage.getItem('stark-tema') || 'auto'; } catch (e) {}
  var t = p === 'claro' || p === 'oscuro' ? p : (matchMedia('(prefers-color-scheme: dark)').matches ? 'oscuro' : ((new Date().getHours() >= 6 && new Date().getHours() < 19) ? 'claro' : 'oscuro'));
  document.documentElement.dataset.tema = t;
  if (t === 'claro') document.querySelector('meta[name="theme-color"]').content = '#F5F1EA';
})();

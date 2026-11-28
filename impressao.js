'use strict';
/* Faz cada folha de súmula caber em uma única página ao imprimir. */
(function () {
  const AVAIL = 900; // altura útil (px) em A4, descontando margens, logo e título
  const tab = () => document.querySelector('#conteudo table.sm');
  window.addEventListener('beforeprint', () => {
    const t = tab(); if (!t) return;
    t.style.zoom = '';
    const h = t.getBoundingClientRect().height;
    if (h > AVAIL) t.style.zoom = (AVAIL / h).toFixed(3);
  });
  window.addEventListener('afterprint', () => { const t = tab(); if (t) t.style.zoom = ''; });
})();

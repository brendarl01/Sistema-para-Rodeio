'use strict';
/* Faz cada súmula ocupar a página A4 inteira ao imprimir (uma folha por página). */
(function () {
  const AW = 725, AH = 960; // área útil (px) de uma A4 com margens de 8 mm, descontando a logo do topo
  const tab = () => document.querySelector('#conteudo table.sm');
  function limpa(t) {
    t.style.zoom = ''; t.style.height = '';
    if (t.dataset.w0 !== undefined) t.style.width = t.dataset.w0;
    document.body.classList.remove('imp-sumula');
  }
  window.addEventListener('beforeprint', () => {
    const t = tab(); if (!t) return;
    if (t.dataset.w0 === undefined) t.dataset.w0 = t.style.width;
    limpa(t);
    const r = t.getBoundingClientRect();
    const z = Math.min(AW / r.width, AH / r.height, 3);
    document.body.classList.add('imp-sumula');
    t.style.zoom = z.toFixed(3);
    t.style.width = (AW / z).toFixed(1) + 'px';
    t.style.height = (AH / z).toFixed(1) + 'px';
  });
  window.addEventListener('afterprint', () => {
    const t = tab(); if (t) limpa(t);
    document.body.classList.remove('imp-lista');
    if (refez) { TUDO = false; refez = false; render(); }
  });
})();
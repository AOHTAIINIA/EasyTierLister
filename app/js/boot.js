'use strict';

window.__errors = [];
addEventListener('error', function (e) { __errors.push(e.message + ' @ ' + (e.filename || '').split('/').pop() + ':' + e.lineno); });
addEventListener('unhandledrejection', function (e) { __errors.push('promise: ' + (e.reason && (e.reason.stack || e.reason.message) || e.reason)); });
(function () {
  var d = document.documentElement, q = new URLSearchParams(location.search), m = null;
  try { m = localStorage.getItem('etl-motion'); } catch (e) {  }
  if (!m) m = (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) ? 'reduced' : 'full';
  d.dataset.motion = q.get('motion') || m;
  if (q.get('gpu') === '0') d.dataset.gpu = 'off';
})();


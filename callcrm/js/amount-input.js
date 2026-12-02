/* Montants lisibles : les champs numériques s'affichent avec séparateurs de milliers (10 000,00) et se reformatent pendant la saisie.
   Le code et le serveur reçoivent toujours le nombre brut (10000.00) : .value et .valueAsNumber sont redéfinis sur le champ,
   et l'envoi du formulaire (événement formdata) remplace le texte affiché par la valeur brute.
   Non concernés : champs avec un maximum < 1 000 (âge, durée, %), identifiants / années / codes (nom ou libellé), et data-no-group. Même fichier dans gestion et Call CRM Nextcloud. */
(function () {
  'use strict';
  if (typeof window === 'undefined' || !window.HTMLInputElement) return;
  var proto = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  var SPACE = ' ';
  function norm(text) {  // texte affiché → nombre brut « 12345.6 » ('' si vide)
    var s = String(text == null ? '' : text).replace(/[\s  ']/g, '');
    var neg = s.charAt(0) === '-';
    // « 10.000,00 » ou « 1.250.000 » : les points sont des séparateurs de milliers ; sinon point ou virgule = décimale.
    if (s.indexOf(',') >= 0 || /^\d{1,3}(\.\d{3}){2,}$/.test(s)) s = s.replace(/\./g, '');
    s = s.replace(/,/g, '.').replace(/[^0-9.]/g, '');
    var i = s.indexOf('.');
    if (i >= 0) s = s.slice(0, i + 1) + s.slice(i + 1).replace(/\./g, '');
    return (neg ? '-' : '') + s;
  }
  function group(raw, decimals) {  // nombre brut → « 12 345,60 »
    if (raw === '' || raw === '-') return raw;
    var neg = raw.charAt(0) === '-', body = neg ? raw.slice(1) : raw, parts = body.split('.');
    var whole = parts[0].replace(/^0+(?=\d)/, ''), dec = parts.length > 1 ? parts[1] : null;
    if (decimals != null && whole !== '') { dec = ((dec || '') + '00').slice(0, Math.max(decimals, (dec || '').replace(/0+$/, '').length)); }
    whole = whole.replace(/\B(?=(\d{3})+(?!\d))/g, SPACE);
    return (neg ? '-' : '') + whole + (dec != null ? ',' + dec : '');
  }
  function wanted(el) {
    if (el.__amount || el.type !== 'number' || el.hasAttribute('data-no-group')) return false;
    var hint = [el.name, el.id, el.getAttribute('aria-label'), el.getAttribute('placeholder')].join(' ');
    if (/identifiant|n°|num[ée]ro|ann[ée]e|\b(id|year|code|port|extension|poste|number|pk)\b/i.test(hint)) return false;  // identifiants, années, codes
    var max = el.getAttribute('max');
    return max === null || max === '' || Number(max) >= 1000;
  }
  function money(el) { return el.__step === '0.01'; }
  function check(el) {
    var raw = norm(proto.get.call(el)), n = Number(raw), msg = '';
    if (raw !== '' && raw !== '-') {
      if (!isFinite(n)) msg = 'Nombre attendu.';
      else if (el.__min !== null && el.__min !== '' && n < Number(el.__min)) msg = 'Valeur minimale : ' + group(norm(el.__min)) + '.';
      else if (el.__max !== null && el.__max !== '' && n > Number(el.__max)) msg = 'Valeur maximale : ' + group(norm(el.__max)) + '.';
    }
    el.setCustomValidity(msg);
  }
  function enhance(el) {
    if (!wanted(el)) return;
    var current = proto.get.call(el) || el.getAttribute('value') || '';
    el.__amount = true; el.__step = el.getAttribute('step'); el.__min = el.getAttribute('min'); el.__max = el.getAttribute('max');
    el.type = 'text'; el.setAttribute('inputmode', el.__step === '1' || el.__step === null ? 'numeric' : 'decimal');
    el.setAttribute('autocomplete', 'off'); el.classList.add('amount-input');
    Object.defineProperty(el, 'value', {configurable: true,
      get: function () { return norm(proto.get.call(el)); },
      set: function (v) { proto.set.call(el, group(norm(v), money(el) && document.activeElement !== el ? 2 : null)); check(el); }});
    Object.defineProperty(el, 'valueAsNumber', {configurable: true,
      get: function () { var r = el.value; return r === '' || r === '-' ? NaN : Number(r); },
      set: function (n) { el.value = isFinite(n) ? String(n) : ''; }});
    el.value = current;
    el.addEventListener('input', function () {  // reformatage en direct, curseur conservé (compté en chiffres)
      var shown = proto.get.call(el), caret = el.selectionStart == null ? shown.length : el.selectionStart;
      var before = shown.slice(0, caret).replace(/[^0-9,.\-]/g, '').length;
      var next = group(norm(shown), null);
      if (next !== shown) {
        proto.set.call(el, next);
        var pos = 0, seen = 0;
        while (pos < next.length && seen < before) { if (/[0-9,.\-]/.test(next.charAt(pos))) seen++; pos++; }
        try { el.setSelectionRange(pos, pos); } catch (e) {}
      }
      check(el);
    }, true);
    el.addEventListener('blur', function () { el.value = el.value; });
    if (el.form && !el.form.__amountForm) {
      el.form.__amountForm = true;
      el.form.addEventListener('formdata', function (e) {
        Array.prototype.forEach.call(e.target.elements, function (x) {
          if (x.__amount && x.name && !x.disabled) e.formData.set(x.name, x.value);
        });
      });
    }
  }
  // Envoi classique (non intercepté par le code de la page) : le champ envoie la valeur brute ; formdata couvre les autres cas.
  document.addEventListener('submit', function (e) {
    if (e.defaultPrevented || !e.target.elements) return;
    Array.prototype.forEach.call(e.target.elements, function (x) { if (x.__amount) proto.set.call(x, x.value); });
  });
  function scan(root) {
    if (root.nodeType !== 1) return;
    if (root.tagName === 'INPUT') { enhance(root); return; }
    Array.prototype.forEach.call(root.querySelectorAll('input[type="number"]'), enhance);
  }
  function start() {
    scan(document.body);
    new MutationObserver(function (list) {
      list.forEach(function (m) {
        if (m.type === 'attributes') enhance(m.target);
        else Array.prototype.forEach.call(m.addedNodes, scan);
      });
    }).observe(document.body, {childList: true, subtree: true, attributes: true, attributeFilter: ['type']});
  }
  window.amountInput = {norm: norm, group: group, enhance: enhance};
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();

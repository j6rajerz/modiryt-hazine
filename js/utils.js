/* utils.js — shared helpers */
'use strict';

const Utils = (() => {
  const FA_DIGITS = ['۰','۱','۲','۳','۴','۵','۶','۷','۸','۹'];

  function toFaDigits(input) {
    return String(input).replace(/[0-9]/g, d => FA_DIGITS[+d]);
  }

  function toEnDigits(input) {
    if (input == null) return input;
    return String(input).replace(/[۰-۹]/g, d => FA_DIGITS.indexOf(d)).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
  }

  function formatCurrency(amount) {
    const n = Math.round(Number(amount) || 0);
    const withCommas = n.toLocaleString('en-US');
    return toFaDigits(withCommas);
  }

  function parseAmountInput(str) {
    if (str == null) return 0;
    const en = toEnDigits(String(str)).replace(/[,٬،\s]/g, '');
    const n = parseFloat(en);
    return isNaN(n) ? 0 : n;
  }

  function uid() {
    if (crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'id-' + Date.now() + '-' + Math.random().toString(36).slice(2, 10);
  }

  function pad2(n) { return String(n).padStart(2, '0'); }

  function nowTimeString() {
    const d = new Date();
    return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  }

  function debounce(fn, wait) {
    let t;
    return (...args) => {
      clearTimeout(t);
      t = setTimeout(() => fn(...args), wait);
    };
  }

  function toast(message, type = 'success') {
    const host = document.getElementById('toast-host');
    if (!host) return;
    const el = document.createElement('div');
    el.className = `toast toast--${type}`;
    el.textContent = message;
    host.appendChild(el);
    requestAnimationFrame(() => el.classList.add('toast--show'));
    setTimeout(() => {
      el.classList.remove('toast--show');
      setTimeout(() => el.remove(), 300);
    }, 2600);
  }

  function animateCount(el, target, duration = 700, formatter = (v) => toFaDigits(Math.round(v))) {
    const start = 0;
    const startTime = performance.now();
    function step(t) {
      const p = Math.min(1, (t - startTime) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      el.textContent = formatter(start + (target - start) * eased);
      if (p < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str == null ? '' : String(str);
    return div.innerHTML;
  }

  return { toFaDigits, toEnDigits, formatCurrency, parseAmountInput, uid, pad2, nowTimeString, debounce, toast, animateCount, escapeHtml };
})();

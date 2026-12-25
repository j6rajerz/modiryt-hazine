/* expenses.js — expense state, CRUD, list rendering, search & filters */
'use strict';

const Expenses = (() => {
  let cache = [];
  let currentFilters = { title: '', min: null, max: null, from: null, to: null, quick: 'all' };
  let currentSearch = '';
  let currentSort = 'newest';/* expenses.js — expense state, CRUD, list rendering, search & filters */
'use strict';

const Expenses = (() => {
  let cache = [];
  let currentFilters = { title: '', min: null, max: null, from: null, to: null, quick: 'all' };
  let currentSearch = '';
  let currentSort = 'newest';
  let editingId = null;

  async function load() {
    cache = await DB.getAll();
    return cache;
  }

  function all() { return cache; }

  function buildExpense({ id, title, amount, dateJalali, time, description, bank }) {
    const now = new Date();
    const [jy, jm, jd] = Jalali.parseJalaliString(dateJalali) || Jalali.today();
    return {
      id: id || Utils.uid(),
      title: title.trim(),
      amount: Number(amount) || 0,
      dateJalali: `${jy}/${Utils.pad2(jm)}/${Utils.pad2(jd)}`,
      dateGregorian: Jalali.jalaliToGregorianDate(jy, jm, jd).toISOString().slice(0, 10),
      time: time || Utils.nowTimeString(),
      description: (description || '').trim(),
      bank: bank || '',
      createdAt: id ? (cache.find(e => e.id === id) || {}).createdAt || now.toISOString() : now.toISOString(),
      updatedAt: now.toISOString(),
    };
  }

  async function create(data) {
    const expense = buildExpense(data);
    await DB.addExpense(expense);
    cache.push(expense);
    return expense;
  }

  async function createBatch(list) {
    const now = new Date();
    const built = list.map(item => ({
      id: Utils.uid(),
      title: item.title.trim(),
      amount: Number(item.amount) || 0,
      dateJalali: item.dateJalali,
      dateGregorian: item.dateGregorian,
      time: item.time,
      description: item.description || '',
      bank: item.bank || '',
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    }));
    await DB.addExpenses(built);
    cache.push(...built);
    return built;
  }

  async function update(id, data) {
    const expense = buildExpense({ ...data, id });
    await DB.updateExpense(expense);
    const idx = cache.findIndex(e => e.id === id);
    if (idx !== -1) cache[idx] = expense;
    return expense;
  }

  async function remove(id) {
    await DB.deleteExpense(id);
    cache = cache.filter(e => e.id !== id);
  }

  async function clearAll() {
    await DB.clearAll();
    cache = [];
  }

  function setSearch(q) { currentSearch = (q || '').trim(); }
  function setSort(s) { currentSort = s; }
  function setFilters(f) { currentFilters = { ...currentFilters, ...f }; }
  function resetFilters() { currentFilters = { title: '', min: null, max: null, from: null, to: null, quick: 'all' }; }
  function getFilters() { return currentFilters; }
  function setEditingId(id) { editingId = id; }
  function getEditingId() { return editingId; }

  function matchesSearch(exp, q) {
    if (!q) return true;
    const needle = Utils.toEnDigits(q).toLowerCase();
    const haystack = [
      exp.title, exp.description, String(exp.amount),
      Utils.toEnDigits(exp.dateJalali),
    ].join(' ').toLowerCase();
    return haystack.includes(needle);
  }

  function inQuickRange(exp, quick) {
    if (!quick || quick === 'all') return true;
    const today = Jalali.today();
    const expDate = Jalali.parseJalaliString(exp.dateJalali);
    if (!expDate) return false;
    if (quick === 'today') {
      return Jalali.compare(expDate, today) === 0;
    }
    if (quick === 'week') {
      const start = Jalali.startOfWeek(today);
      return Jalali.compare(expDate, start) >= 0 && Jalali.compare(expDate, today) <= 0;
    }
    if (quick === 'month') {
      return expDate[0] === today[0] && expDate[1] === today[1];
    }
    return true;
  }

  function matchesFilters(exp, f) {
    if (f.title && !exp.title.toLowerCase().includes(f.title.toLowerCase())) return false;
    if (f.min != null && f.min !== '' && exp.amount < Number(f.min)) return false;
    if (f.max != null && f.max !== '' && exp.amount > Number(f.max)) return false;
    if (f.from) {
      const from = Jalali.parseJalaliString(f.from);
      const d = Jalali.parseJalaliString(exp.dateJalali);
      if (from && d && Jalali.compare(d, from) < 0) return false;
    }
    if (f.to) {
      const to = Jalali.parseJalaliString(f.to);
      const d = Jalali.parseJalaliString(exp.dateJalali);
      if (to && d && Jalali.compare(d, to) > 0) return false;
    }
    if (!inQuickRange(exp, f.quick)) return false;
    return true;
  }

  function sortList(list, sort) {
    const sorted = [...list];
    switch (sort) {
      case 'oldest':
        sorted.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
        break;
      case 'highest':
        sorted.sort((a, b) => b.amount - a.amount);
        break;
      case 'lowest':
        sorted.sort((a, b) => a.amount - b.amount);
        break;
      case 'newest':
      default:
        sorted.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    }
    return sorted;
  }

  function query({ search = currentSearch, filters = currentFilters, sort = currentSort } = {}) {
    let list = cache.filter(e => matchesSearch(e, search) && matchesFilters(e, filters));
    return sortList(list, sort);
  }

  function byId(id) { return cache.find(e => e.id === id); }

  function statsFor(list) {
    const count = list.length;
    const total = list.reduce((s, e) => s + e.amount, 0);
    const avg = count ? total / count : 0;
    const max = count ? Math.max(...list.map(e => e.amount)) : 0;
    const min = count ? Math.min(...list.map(e => e.amount)) : 0;
    return { count, total, avg, max, min };
  }

  function todayStats() {
    const today = Jalali.today();
    const list = cache.filter(e => {
      const d = Jalali.parseJalaliString(e.dateJalali);
      return d && Jalali.compare(d, today) === 0;
    });
    return statsFor(list);
  }

  function monthStats() {
    const today = Jalali.today();
    const list = cache.filter(e => {
      const d = Jalali.parseJalaliString(e.dateJalali);
      return d && d[0] === today[0] && d[1] === today[1];
    });
    return statsFor(list);
  }

  return {
    load, all, create, createBatch, update, remove, clearAll,
    setSearch, setSort, setFilters, resetFilters, getFilters,
    setEditingId, getEditingId,
    query, byId, statsFor, todayStats, monthStats, buildExpense,
  };
})();

  let editingId = null;

  async function load() {
    cache = await DB.getAll();
    return cache;
  }

  function all() { return cache; }

  function buildExpense({ id, title, amount, dateJalali, time, description, bank }) {
    const now = new Date();
    const [jy, jm, jd] = Jalali.parseJalaliString(dateJalali) || Jalali.today();
    return {
      id: id || Utils.uid(),
      title: title.trim(),
      amount: Number(amount) || 0,
      dateJalali: `${jy}/${Utils.pad2(jm)}/${Utils.pad2(jd)}`,
      dateGregorian: Jalali.jalaliToGregorianDate(jy, jm, jd).toISOString().slice(0, 10),
      time: time || Utils.nowTimeString(),
      description: (description || '').trim(),
      bank: bank || '',
      createdAt: id ? (cache.find(e => e.id === id) || {}).createdAt || now.toISOString() : now.toISOString(),
      updatedAt: now.toISOString(),
    };
  }

  async function create(data) {
    const expense = buildExpense(data);
    await DB.addExpense(expense);
    cache.push(expense);
    return expense;
  }

  async function createBatch(list) {
    const now = new Date();
    const built = list.map(item => ({
      id: Utils.uid(),
      title: item.title.trim(),
      amount: Number(item.amount) || 0,
      dateJalali: item.dateJalali,
      dateGregorian: item.dateGregorian,
      time: item.time,
      description: item.description || '',
      bank: item.bank || '',
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    }));
    await DB.addExpenses(built);
    cache.push(...built);
    return built;
  }

  async function update(id, data) {
    const expense = buildExpense({ ...data, id });
    await DB.updateExpense(expense);
    const idx = cache.findIndex(e => e.id === id);
    if (idx !== -1) cache[idx] = expense;
    return expense;
  }

  async function remove(id) {
    await DB.deleteExpense(id);
    cache = cache.filter(e => e.id !== id);
  }

  async function clearAll() {
    await DB.clearAll();
    cache = [];
  }

  function setSearch(q) { currentSearch = (q || '').trim(); }
  function setSort(s) { currentSort = s; }
  function setFilters(f) { currentFilters = { ...currentFilters, ...f }; }
  function resetFilters() { currentFilters = { title: '', min: null, max: null, from: null, to: null, quick: 'all' }; }
  function getFilters() { return currentFilters; }
  function setEditingId(id) { editingId = id; }
  function getEditingId() { return editingId; }

  function matchesSearch(exp, q) {
    if (!q) return true;
    const needle = Utils.toEnDigits(q).toLowerCase();
    const haystack = [
      exp.title, exp.description, String(exp.amount),
      Utils.toEnDigits(exp.dateJalali),
    ].join(' ').toLowerCase();
    return haystack.includes(needle);
  }

  function inQuickRange(exp, quick) {
    if (!quick || quick === 'all') return true;
    const today = Jalali.today();
    const expDate = Jalali.parseJalaliString(exp.dateJalali);
    if (!expDate) return false;
    if (quick === 'today') {
      return Jalali.compare(expDate, today) === 0;
    }
    if (quick === 'week') {
      const start = Jalali.startOfWeek(today);
      return Jalali.compare(expDate, start) >= 0 && Jalali.compare(expDate, today) <= 0;
    }
    if (quick === 'month') {
      return expDate[0] === today[0] && expDate[1] === today[1];
    }
    return true;
  }

  function matchesFilters(exp, f) {
    if (f.title && !exp.title.toLowerCase().includes(f.title.toLowerCase())) return false;
    if (f.min != null && f.min !== '' && exp.amount < Number(f.min)) return false;
    if (f.max != null && f.max !== '' && exp.amount > Number(f.max)) return false;
    if (f.from) {
      const from = Jalali.parseJalaliString(f.from);
      const d = Jalali.parseJalaliString(exp.dateJalali);
      if (from && d && Jalali.compare(d, from) < 0) return false;
    }
    if (f.to) {
      const to = Jalali.parseJalaliString(f.to);
      const d = Jalali.parseJalaliString(exp.dateJalali);
      if (to && d && Jalali.compare(d, to) > 0) return false;
    }
    if (!inQuickRange(exp, f.quick)) return false;
    return true;
  }

  function sortList(list, sort) {
    const sorted = [...list];
    switch (sort) {
      case 'oldest':
        sorted.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
        break;
      case 'highest':
        sorted.sort((a, b) => b.amount - a.amount);
        break;
      case 'lowest':
        sorted.sort((a, b) => a.amount - b.amount);
        break;
      case 'newest':
      default:
        sorted.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    }
    return sorted;
  }

  function query({ search = currentSearch, filters = currentFilters, sort = currentSort } = {}) {
    let list = cache.filter(e => matchesSearch(e, search) && matchesFilters(e, filters));
    return sortList(list, sort);
  }

  function byId(id) { return cache.find(e => e.id === id); }

  function statsFor(list) {
    const count = list.length;
    const total = list.reduce((s, e) => s + e.amount, 0);
    const avg = count ? total / count : 0;
    const max = count ? Math.max(...list.map(e => e.amount)) : 0;
    const min = count ? Math.min(...list.map(e => e.amount)) : 0;
    return { count, total, avg, max, min };
  }

  function todayStats() {
    const today = Jalali.today();
    const list = cache.filter(e => {
      const d = Jalali.parseJalaliString(e.dateJalali);
      return d && Jalali.compare(d, today) === 0;
    });
    return statsFor(list);
  }

  function monthStats() {
    const today = Jalali.today();
    const list = cache.filter(e => {
      const d = Jalali.parseJalaliString(e.dateJalali);
      return d && d[0] === today[0] && d[1] === today[1];
    });
    return statsFor(list);
  }

  return {
    load, all, create, createBatch, update, remove, clearAll,
    setSearch, setSort, setFilters, resetFilters, getFilters,
    setEditingId, getEditingId,
    query, byId, statsFor, todayStats, monthStats, buildExpense,
  };
})();

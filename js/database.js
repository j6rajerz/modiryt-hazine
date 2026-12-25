/* database.js — IndexedDB persistence layer */
'use strict';

const DB = (() => {
  const DB_NAME = 'jr-expense-db';
  const DB_VERSION = 1;
  const STORE = 'expenses';
  let dbPromise = null;

  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE)) {
          const store = db.createObjectStore(STORE, { keyPath: 'id' });
          store.createIndex('createdAt', 'createdAt', { unique: false });
          store.createIndex('dateJalali', 'dateJalali', { unique: false });
        }
      };
      req.onsuccess = (e) => resolve(e.target.result);
      req.onerror = (e) => reject(e.target.error);
    });
    return dbPromise;
  }

  async function tx(mode) {
    const db = await open();
    const t = db.transaction(STORE, mode);
    return { t, store: t.objectStore(STORE) };
  }

  function reqToPromise(req) {
    return new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function addExpense(expense) {
    const { store } = await tx('readwrite');
    await reqToPromise(store.add(expense));
    return expense;
  }

  async function addExpenses(expenses) {
    const { t, store } = await tx('readwrite');
    for (const exp of expenses) store.add(exp);
    return new Promise((resolve, reject) => {
      t.oncomplete = () => resolve(expenses);
      t.onerror = () => reject(t.error);
    });
  }

  async function updateExpense(expense) {
    const { store } = await tx('readwrite');
    await reqToPromise(store.put(expense));
    return expense;
  }

  async function deleteExpense(id) {
    const { store } = await tx('readwrite');
    await reqToPromise(store.delete(id));
    return id;
  }

  async function getAll() {
    const { store } = await tx('readonly');
    const result = await reqToPromise(store.getAll());
    return result || [];
  }

  async function clearAll() {
    const { store } = await tx('readwrite');
    await reqToPromise(store.clear());
    return true;
  }

  return { addExpense, addExpenses, updateExpense, deleteExpense, getAll, clearAll };
})();

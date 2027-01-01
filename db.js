/* db.js — تخزين الصفحات والإعدادات في IndexedDB */
(function () {
  'use strict';

  var DB_NAME = 'saboora';
  var DB_VER = 1;
  var dbPromise = null;

  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      if (!window.indexedDB) { reject(new Error('المتصفح مش بيدعم IndexedDB')); return; }
      var req = indexedDB.open(DB_NAME, DB_VER);
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains('pages')) {
          var s = db.createObjectStore('pages', { keyPath: 'id' });
          s.createIndex('order', 'order');
        }
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta', { keyPath: 'k' });
        }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
      req.onblocked = function () { reject(new Error('قاعدة البيانات مقفولة في تاب تاني')); };
    });
    return dbPromise;
  }

  function store(name, mode) {
    return open().then(function (db) {
      return db.transaction(name, mode).objectStore(name);
    });
  }

  function wrap(request) {
    return new Promise(function (resolve, reject) {
      request.onsuccess = function () { resolve(request.result); };
      request.onerror = function () { reject(request.error); };
    });
  }

  var DB = {
    open: open,

    allPages: function () {
      return store('pages', 'readonly').then(function (s) {
        return wrap(s.getAll());
      }).then(function (rows) {
        rows = rows || [];
        rows.sort(function (a, b) { return (a.order || 0) - (b.order || 0); });
        return rows;
      });
    },

    getPage: function (id) {
      return store('pages', 'readonly').then(function (s) { return wrap(s.get(id)); });
    },

    putPage: function (page) {
      page.updatedAt = Date.now();
      return store('pages', 'readwrite').then(function (s) { return wrap(s.put(page)); });
    },

    deletePage: function (id) {
      return store('pages', 'readwrite').then(function (s) { return wrap(s.delete(id)); });
    },

    getMeta: function (key, fallback) {
      return store('meta', 'readonly').then(function (s) { return wrap(s.get(key)); })
        .then(function (row) { return row === undefined ? fallback : row.v; })
        .catch(function () { return fallback; });
    },

    setMeta: function (key, value) {
      return store('meta', 'readwrite').then(function (s) { return wrap(s.put({ k: key, v: value })); });
    },

    /* حجم التخزين المستخدم (تقريبي) */
    usage: function () {
      if (navigator.storage && navigator.storage.estimate) {
        return navigator.storage.estimate().then(function (e) {
          return { used: e.usage || 0, quota: e.quota || 0 };
        }).catch(function () { return { used: 0, quota: 0 }; });
      }
      return Promise.resolve({ used: 0, quota: 0 });
    }
  };

  window.DB = DB;
})();

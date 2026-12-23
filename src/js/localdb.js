/* 本地数据层（LocalDB）：不连云端，用 IndexedDB 在浏览器本机持久化业务数据。
 *
 * 设计目标：把 src/js/cloud.js 的对外接口形状保持原样（boot / run / saveRecord /
 * destroyRecord / status / onChange / CLASSES / Parse），只把「后端」从平台云换成
 * 本机 IndexedDB。这样 src/js/db.js 与全部页面代码一行都不用改。
 *
 * 为什么不用 localStorage：137 份简历正文就有 1.6MB，加上原件很快超过 5MB 上限；
 * IndexedDB 容量大得多，且写入是异步的，与现有 Promise 接口天然契合。
 *
 * 数据结构：每个 class 一个 object store（keyPath = 'objectId'），记录为
 * { objectId, createdAt, updatedAt, ...字段 }。createdAt/updatedAt 保持 ISO 字符串，
 * 与云端行形状一致（db.js 的 fromRow 依赖它们）。
 */
(function (global) {
  'use strict';

  var DB_NAME = 'recruit-interviewer-local';
  var DB_VERSION = 2;
  /* 与云端一致的 16 张表名。本地模式下表名仍用 CLASSES 的键，只是不带云端前缀。 */
  var CLASS_NAMES = [
    'jobs', 'candidates', 'sessions', 'reviews', 'interviews', 'employees',
    'offers', 'approvals', 'offerContacts', 'appUsers', 'platforms',
    'jobPublishes', 'resumeSyncs', 'resumeFiles', 'rounds'
  ];

  var dbPromise = null;
  var memStore = null;        /* 无 IndexedDB 时的内存兜底 */
  var memoryFallback = false;

  function openDb() {
    if (dbPromise) return dbPromise;
    if (typeof indexedDB === 'undefined' || !indexedDB) {
      memoryFallback = true;
      return Promise.resolve(null);
    }
    dbPromise = new Promise(function (resolve) {
      var req;
      try { req = indexedDB.open(DB_NAME, DB_VERSION); } catch (e) { memoryFallback = true; resolve(null); return; }
      req.onupgradeneeded = function () {
        var db = req.result;
        CLASS_NAMES.forEach(function (name) {
          if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: 'objectId' });
        });
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { memoryFallback = true; resolve(null); };
      req.onblocked = function () { memoryFallback = true; resolve(null); };
    });
    return dbPromise;
  }

  function tx(db, store, mode) {
    /* 未在 CLASS_NAMES 里的表（如 auth.js 直接用的 ri_app_users）走内存兜底，
       避免 "对象仓库不存在" 直接把整页查询打挂。 */
    if (!db.objectStoreNames.contains(store)) return null;
    return db.transaction(store, mode).objectStore(store);
  }

  function memAll(cls) {
    if (!memStore) memStore = {};
    if (!memStore[cls]) memStore[cls] = [];
    return memStore[cls];
  }

  function allRows(cls) {
    return openDb().then(function (db) {
      if (memoryFallback || !db) return memAll(cls).slice();
      var st = tx(db, cls, 'readonly');
      if (!st) return memAll(cls).slice();
      return new Promise(function (resolve, reject) {
        var out = [];
        var req = st.openCursor();
        req.onsuccess = function () {
          var cur = req.result;
          if (cur) { out.push(cur.value); cur.continue(); }
          else resolve(out);
        };
        req.onerror = function () { reject(req.error); };
      });
    });
  }

  function getRow(cls, id) {
    return openDb().then(function (db) {
      if (memoryFallback || !db) {
        var hit = memAll(cls).filter(function (r) { return r.objectId === id; })[0];
        return hit ? Object.assign({}, hit) : null;
      }
      var st = tx(db, cls, 'readonly');
      if (!st) {
        var hit = memAll(cls).filter(function (r) { return r.objectId === id; })[0];
        return hit ? Object.assign({}, hit) : null;
      }
      return new Promise(function (resolve, reject) {
        var req = st.get(id);
        req.onsuccess = function () { resolve(req.result || null); };
        req.onerror = function () { reject(req.error); };
      });
    });
  }

  function putRow(cls, row) {
    return openDb().then(function (db) {
      if (cls === 'appUsers') appUsersCache = appUsersCache.filter(function (r) { return r.objectId !== row.objectId; }).concat([row]);
      if (memoryFallback || !db) {
        var list = memAll(cls);
        var i = -1;
        for (var k = 0; k < list.length; k++) { if (list[k].objectId === row.objectId) { i = k; break; } }
        if (i >= 0) list[i] = row; else list.push(row);
        return row;
      }
      var st = tx(db, cls, 'readwrite');
      if (!st) {
        var list = memAll(cls);
        var i = -1;
        for (var k = 0; k < list.length; k++) { if (list[k].objectId === row.objectId) { i = k; break; } }
        if (i >= 0) list[i] = row; else list.push(row);
        return row;
      }
      return new Promise(function (resolve, reject) {
        var req = st.put(row);
        req.onsuccess = function () { resolve(row); };
        req.onerror = function () { reject(req.error); };
      });
    });
  }

  function delRow(cls, id) {
    return openDb().then(function (db) {
      if (cls === 'appUsers') appUsersCache = appUsersCache.filter(function (r) { return r.objectId !== id; });
      if (memoryFallback || !db) {
        memStore = memStore || {};
        memStore[cls] = (memStore[cls] || []).filter(function (r) { return r.objectId !== id; });
        return;
      }
      var st = tx(db, cls, 'readwrite');
      if (!st) {
        memStore = memStore || {};
        memStore[cls] = (memStore[cls] || []).filter(function (r) { return r.objectId !== id; });
        return;
      }
      return new Promise(function (resolve, reject) {
        var req = st.delete(id);
        req.onsuccess = function () { resolve(); };
        req.onerror = function () { reject(req.error); };
      });
    });
  }

  /* 本地账号缓存：IndexedDB 无法同步读取，这里在打开后异步同步一份，供 _hasAppUsers 同步判定 */
  var appUsersCache = [];
  function refreshAppUsersCache() {
    return allRows('appUsers').then(function (rows) { appUsersCache = rows || []; return appUsersCache; }, function () { return appUsersCache; });
  }

  function genId() {
    return 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
  }

  /* ---------------- 与 Parse 相反的查询条件判断 ---------------- */

  /* 记录值可能是 ISO 字符串（日期字段）或任意标量。比较时把两侧都尽量按值比较。 */
  function cmp(a, b) {
    if (a === b) return 0;
    if (a == null && b == null) return 0;
    if (a == null) return -1;
    if (b == null) return 1;
    if (typeof a === 'string' && typeof b === 'string') {
      /* ISO 日期按时间比较 */
      var ta = Date.parse(a), tb = Date.parse(b);
      if (!isNaN(ta) && !isNaN(tb) && /\d{4}-\d{2}-\d{2}/.test(a) && /\d{4}-\d{2}-\d{2}/.test(b)) {
        return ta - tb;
      }
      return a < b ? -1 : (a > b ? 1 : 0);
    }
    return a < b ? -1 : (a > b ? 1 : 0);
  }

  function matchOne(rec, key, cond) {
    var v = rec[key];
    if (cond && typeof cond === 'object' && !Array.isArray(cond) && !(cond instanceof Date)) {
      var ok = true;
      Object.keys(cond).forEach(function (op) {
        var val = cond[op];
        if (op === '$in') { if (!Array.isArray(val) || val.indexOf(v) === -1) ok = false; }
        else if (op === '$nin') { if (val && Array.isArray(val) && val.indexOf(v) !== -1) ok = false; }
        else if (op === '$ne') { if (v === val) ok = false; }
        /* 范围比较与 Parse 一致：字段缺失时不匹配（否则 $lt 会把无值记录也带出来） */
        else if (op === '$gt') { if (v == null || !(cmp(v, val) > 0)) ok = false; }
        else if (op === '$gte') { if (v == null || !(cmp(v, val) >= 0)) ok = false; }
        else if (op === '$lt') { if (v == null || !(cmp(v, val) < 0)) ok = false; }
        else if (op === '$lte') { if (v == null || !(cmp(v, val) <= 0)) ok = false; }
        else if (op === '$exists') { if (val && v == null) ok = false; if (!val && v != null) ok = false; }
        else if (op === '$contains') { if (v == null || String(v).toLowerCase().indexOf(String(val).toLowerCase()) === -1) ok = false; }
        else if (op === '$startsWith') { if (v == null || String(v).indexOf(String(val)) !== 0) ok = false; }
        else if (op === '$regex') {
          try { if (!new RegExp(String(val), 'i').test(String(v == null ? '' : v))) ok = false; }
          catch (e) { ok = false; }
        }
      });
      return ok;
    }
    if (Array.isArray(cond)) return cond.indexOf(v) !== -1;
    if (cond === null) return v == null;
    return v === cond;
  }

  function matchWhere(rec, where) {
    if (!where) return true;
    var ok = true;
    Object.keys(where).forEach(function (k) {
      if (!ok) return;
      if (k === '$and') {
        ok = where[k].every(function (w) { return matchWhere(rec, w); });
        return;
      }
      if (k === '$or') {
        ok = where[k].some(function (w) { return matchWhere(rec, w); });
        return;
      }
      if (!matchOne(rec, k, where[k])) ok = false;
    });
    return ok;
  }

  function sortRows(rows, order) {
    if (!order || !order.key) return rows;
    var key = order.key, asc = !!order.asc;
    return rows.slice().sort(function (a, b) {
      var c = cmp(a[key], b[key]);
      return asc ? c : -c;
    });
  }

  /* ---------------- Parse 兼容层 ---------------- */

  function makeParse() {
    /* 查询条件构造器：把 Parse 链式调用翻译成 where 对象，最后交给本地执行器 */
    function Query(cls) {
      this._cls = cls;
      this._where = {};
      this._limit = 100;
      this._skip = 0;
      this._order = null;
      this._select = null;
    }
    Query.prototype._set = function (key, cond) {
      this._where[key] = (this._where[key] && typeof this._where[key] === 'object')
        ? Object.assign({}, this._where[key], cond) : cond;
      return this;
    };
    Query.prototype.equalTo = function (k, v) { return this._set(k, v); };
    Query.prototype.notEqualTo = function (k, v) { return this._set(k, { $ne: v }); };
    Query.prototype.greaterThan = function (k, v) { return this._set(k, { $gt: v }); };
    Query.prototype.greaterThanOrEqualTo = function (k, v) { return this._set(k, { $gte: v }); };
    Query.prototype.lessThan = function (k, v) { return this._set(k, { $lt: v }); };
    Query.prototype.lessThanOrEqualTo = function (k, v) { return this._set(k, { $lte: v }); };
    Query.prototype.containedIn = function (k, arr) { return this._set(k, { $in: arr || [] }); };
    Query.prototype.notContainedIn = function (k, arr) { return this._set(k, { $nin: arr || [] }); };
    Query.prototype.exists = function (k) { return this._set(k, { $exists: true }); };
    Query.prototype.doesNotExist = function (k) { return this._set(k, { $exists: false }); };
    Query.prototype.matches = function (k, re) { return this._set(k, { $regex: String(re).replace(/^\^|\$$/g, '').replace(/\//g, '') }); };
    Query.prototype.startsWith = function (k, s) { return this._set(k, { $startsWith: s }); };
    Query.prototype.select = function (f) { (this._select = this._select || []).push(f); return this; };
    Query.prototype.ascending = function (k) { this._order = { key: k, asc: true }; return this; };
    Query.prototype.descending = function (k) { this._order = { key: k, asc: false }; return this; };
    Query.prototype.limit = function (n) { this._limit = n; return this; };
    Query.prototype.skip = function (n) { this._skip = n; return this; };
    Query.prototype._run = function () {
      var rows;
      return allRows(this._cls).then(function (all) {
        rows = all.filter(function (r) { return matchWhere(r, this._where); }, this);
        rows = sortRows(rows, this._order);
        if (this._select && this._select.length) {
          rows = rows.map(function (r) {
            var o = { objectId: r.objectId };
            this._select.forEach(function (f) { if (f in r) o[f] = r[f]; });
            return o;
          }, this);
        }
        var start = this._skip || 0;
        return rows.slice(start, this._limit ? start + this._limit : undefined);
      }.bind(this)).then(function (arr) {
        var self = this;
        return arr.map(function (r) { return new ParseObject(self._cls, r, true); });
      }.bind(this));
    };
    Query.prototype.find = function () { return this._run(); };
    Query.prototype.count = function () {
      var self = this;
      return this._run().then(function (rows) { return rows.length; });
    };
    Query.prototype.first = function () {
      var self = this;
      self._limit = 1;
      return self._run().then(function (rows) { return rows[0] || null; });
    };
    Query.or = function () {
      var q = new Query(arguments[0] && arguments[0]._cls);
      q._where = { $or: Array.prototype.map.call(arguments, function (x) { return x._where; }) };
      return q;
    };

    function ParseObject(cls, data, fromDb) {
      this._cls = cls;
      this._data = {};
      this._dirty = {};
      this._saved = !!fromDb;
      this.id = null;
      this.createdAt = null;
      this.updatedAt = null;
      if (data) {
        for (var k in data) {
          if (k === 'objectId') { this.id = data[k]; continue; }
          if (k === 'createdAt' || k === 'updatedAt') { this[k] = data[k]; continue; }
          if (Object.prototype.hasOwnProperty.call(data, k)) this._data[k] = data[k];
        }
      }
    }
    ParseObject.prototype.get = function (k) { return this._data[k]; };
    ParseObject.prototype.set = function (k, v) { this._data[k] = v; this._dirty[k] = true; };
    ParseObject.prototype.toJSON = function () {
      var out = { objectId: this.id };
      if (this.createdAt) out.createdAt = this.createdAt;
      if (this.updatedAt) out.updatedAt = this.updatedAt;
      for (var k in this._data) out[k] = this._data[k];
      return out;
    };
    ParseObject.prototype.save = function () {
      var now = new Date().toISOString();
      if (!this.id) this.id = genId();
      var row = this.toJSON();
      row.objectId = this.id;
      if (!row.createdAt) row.createdAt = now;
      row.updatedAt = now;
      this.createdAt = row.createdAt;
      this.updatedAt = now;
      if (this._cls === 'Class') { /* 兜底：类名在调用时由 Query 决定，这里不处理 */ }
      return putRow(this._cls, row).then(function () { return new ParseObject(this._cls, row, true); }.bind(this));
    };
    ParseObject.prototype.destroy = function () {
      return delRow(this._cls, this.id);
    };

    var Parse = {
      Query: Query,
      Object: {
        /* Parse.Object.extend(cls) 缓存同一类的构造函数 */
        _cache: {},
        extend: function (cls) {
          var key = 'C' + cls;
          if (!Parse.Object._cache[key]) {
            var C = function () { return null; };
            C.prototype.save = function () { return null; };
            Parse.Object._cache[key] = C;
          }
          return Parse.Object._cache[key];
        }
      }
    };
    /* 关键：Parse.Object.extend(cls).createWithoutData(id) 与 new X() 需要能产出实例。
       真实 Parse 的用法是：
         var Cls = Parse.Object.extend('candidates');
         var obj = Cls.createWithoutData(id)   // 按 id 取已有对象
         var obj = new Cls()                    // 新建对象
       所以这里是「工厂」而非普通构造函数。 */
    function makeObjectFactory(Parse) {
      Parse.Object.extend = function (cls) {
        var key = 'C' + cls;
        if (Parse.Object._cache[key]) return Parse.Object._cache[key];
        var F = function () { return new ParseObject(cls, null, false); };
        F.prototype = ParseObject.prototype;
        F.createWithoutData = function (id) {
          var o = new ParseObject(cls, null, true);
          o.id = id;
          return o;
        };
        Parse.Object._cache[key] = F;
        return F;
      };
    }
    makeObjectFactory(Parse);
    return Parse;
  }

  var Parse = makeParse();

  /* ---------------- 对外接口（与 cloud.js 同形） ---------------- */

  var status = 'idle';
  var lastError = '';
  var listeners = [];
  function emit() { listeners.forEach(function (cb) { try { cb(status, lastError); } catch (e) { /* ignore */ } }); }

  function boot() {
    status = 'online';
    emit();
    refreshAppUsersCache();
    return Promise.resolve({ online: true, local: true });
  }

  function run(work) {
    /* 与 Cloud.run 一样的语义：回调里做的事是同步构造查询并返回 Promise */
    return Promise.resolve().then(function () { return work(); });
  }

  function saveRecord(cls, id, fields) {
    var base = id ? getRow(cls, id) : Promise.resolve(null);
    return base.then(function (row) {
      var now = new Date().toISOString();
      var next = row || { objectId: id || genId(), createdAt: now };
      if (!next.objectId) next.objectId = id || genId();
      Object.keys(fields || {}).forEach(function (k) {
        if (fields[k] !== undefined) next[k] = fields[k];
      });
      next.updatedAt = now;
      return putRow(cls, next).then(function () { return next.objectId; });
    });
  }

  function destroyRecord(cls, id) {
    if (!id) return Promise.resolve();
    return delRow(cls, id);
  }

  function findSessionByCode(code) {
    var c = String(code || '').toUpperCase().replace(/\s/g, '');
    if (!c) return Promise.resolve(null);
    return allRows('sessions').then(function (rows) {
      return rows.filter(function (r) { return String(r.code || '').toUpperCase() === c; })[0] || null;
    });
  }

  function goOffline(err) { status = 'offline'; lastError = (err && err.message) || ''; emit(); }

  var LocalDB = {
    boot: boot,
    run: run,
    saveRecord: saveRecord,
    destroyRecord: destroyRecord,
    findSessionByCode: findSessionByCode,
    goOffline: goOffline,
    status: function () { return status; },
    tokenExpired: function () { return Promise.resolve(false); },
    lastError: function () { return lastError; },
    onChange: function (cb) { if (typeof cb === 'function') listeners.push(cb); },
    openId: function () { return 'local'; },
    init: null,
    CLASSES: (function () {
      var m = {};
      CLASS_NAMES.forEach(function (n) { m[n] = n; });
      return m;
    })(),
    Parse: Parse,
    /* 是否存在本地账号（写进 LocalDB 的 appUsers 表）：供 auth.js 判定是否启用账号登录门禁 */
    _hasAppUsers: function () {
      if (memoryFallback || !dbPromise) return (memStore && memStore.appUsers || []).length > 0;
      return appUsersCache.length > 0;
    },
    /* 供测试/调试：直接清空本机数据 */
    _clear: function () {
      memStore = {};
      appUsersCache = [];
      return openDb().then(function (db) {
        if (!db) return;
        return new Promise(function (resolve) {
          var names = CLASS_NAMES.slice();
          (function next(i) {
            if (i >= names.length) { resolve(); return; }
            try { tx(db, names[i], 'readwrite').clear().onsuccess = function () { next(i + 1); }; }
            catch (e) { next(i + 1); }
          })(0);
        });
      });
    }
  };

  global.LocalDB = LocalDB;
})(window);

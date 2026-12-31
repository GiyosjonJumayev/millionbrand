// better-sqlite3's interface on top of sql.js: the same SQLite, compiled for the browser.
let SQL, saved;
export const initSqlite = (sql, bytes) => { SQL = sql; saved = bytes; };
const val = (v) => (v === undefined ? null : typeof v === "boolean" ? Number(v) : typeof v === "bigint" ? Number(v) : v);
const params = (a) => {
  if (a.length === 1 && a[0] && typeof a[0] === "object" && !Array.isArray(a[0]) && !ArrayBuffer.isView(a[0])) {
    const o = {};
    for (const [k, v] of Object.entries(a[0])) o["@" + k] = o[":" + k] = o["$" + k] = val(v);
    return o;
  }
  return a.flat().map(val);
};
class Statement {
  constructor(db, sql) { this.db = db; this.sql = sql; this.live(); }
  live() {
    if (this.gen !== this.db.gen) { this.st = this.db.raw.prepare(this.sql); this.gen = this.db.gen; }
    this.st.reset();
    return this.st;
  }
  bind(a) { const st = this.live(); if (a.length) st.bind(params(a)); return st; }
  row(st) { const names = st.getColumnNames(), v = st.get(), o = {}; for (let i = 0; i < names.length; i++) o[names[i]] = v[i] instanceof Uint8Array ? Buffer.from(v[i]) : v[i]; return this.first ? v[0] : o; }
  pluck() { this.first = true; return this; }
  get(...a) { const st = this.bind(a), r = st.step() ? this.row(st) : undefined; st.reset(); return r; }
  all(...a) { const st = this.bind(a), out = []; while (st.step()) out.push(this.row(st)); st.reset(); return out; }
  *iterate(...a) { yield* this.all(...a); }
  run(...a) {
    const before = this.db.total(), st = this.bind(a);
    st.step(); st.reset();
    const changed = this.db.total() !== before;
    return { changes: changed ? this.db.raw.getRowsModified() : 0, lastInsertRowid: this.db.rowid() };
  }
}
export default class Database {
  constructor() { this.raw = new SQL.Database(saved); this.gen = 0; this.depth = 0; this.fns = []; this.cache = new Map(); }
  one(sql) { const s = this.cache.get(sql) ?? new Statement(this, sql); this.cache.set(sql, s); const st = s.live(); st.step(); const v = st.get()[0]; st.reset(); return v; }
  total() { return this.one("SELECT total_changes()"); }
  rowid() { return this.one("SELECT last_insert_rowid()"); }
  prepare(sql) { return new Statement(this, sql); }
  exec(sql) { this.raw.exec(sql); return this; }
  pragma(p) { if (/journal_mode|busy_timeout/.test(p)) return []; return this.raw.exec("PRAGMA " + p); }
  function(name, o, fn) { this.fns.push([name, fn ?? o]); this.raw.create_function(name, fn ?? o); return this; }
  transaction(fn) {
    const go = (begin) => (...a) => {
      const sp = `sp${this.depth}`, top = this.depth === 0;
      this.raw.exec(top ? begin : `SAVEPOINT ${sp}`);
      this.depth++;
      try { const r = fn(...a); this.raw.exec(top ? "COMMIT" : `RELEASE ${sp}`); return r; }
      catch (e) { try { this.raw.exec(top ? "ROLLBACK" : `ROLLBACK TO ${sp}; RELEASE ${sp}`); } catch { /* already rolled back */ } throw e; }
      finally { this.depth--; }
    };
    return Object.assign(go("BEGIN"), { immediate: go("BEGIN IMMEDIATE"), exclusive: go("BEGIN EXCLUSIVE"), deferred: go("BEGIN") });
  }
  /** The whole database as bytes. sql.js drops statements and functions when it does this, so set them up again. */
  bytes() { const b = this.raw.export(); this.gen++; for (const [n, f] of this.fns) this.raw.create_function(n, f); this.raw.exec("PRAGMA foreign_keys = ON"); return b; }
  async backup() { throw new Error("Not in the test version"); }
  close() {}
}

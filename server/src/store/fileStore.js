import fs from 'node:fs/promises';
import path from 'node:path';

/**
 * Zero-dependency JSON file store. Same async interface as MongoStore so the
 * rest of the app does not care which one is active. Suitable for a personal,
 * single-instance deployment. Use MongoDB for anything bigger.
 */
export class FileStore {
  kind = 'file';
  constructor(dir) {
    this.file = path.join(dir, 'db.json');
    this.data = { collections: {}, docs: {} };
    this.timer = null;
    this.chain = Promise.resolve();
  }

  async init() {
    try {
      this.data = JSON.parse(await fs.readFile(this.file, 'utf8'));
      this.data.collections ??= {};
      this.data.docs ??= {};
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
    }
  }

  #col(name) {
    return (this.data.collections[name] ??= []);
  }

  #persist() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), 150);
  }

  flush() {
    clearTimeout(this.timer);
    const snapshot = JSON.stringify(this.data);
    this.chain = this.chain.then(async () => {
      const tmp = this.file + '.tmp';
      await fs.writeFile(tmp, snapshot);
      await fs.rename(tmp, this.file);
    });
    return this.chain;
  }

  async list(col) {
    return structuredClone(this.#col(col));
  }
  async get(col, id) {
    const d = this.#col(col).find((x) => x.id === id);
    return d ? structuredClone(d) : null;
  }
  async insert(col, doc) {
    this.#col(col).push(structuredClone(doc));
    this.#persist();
    return doc;
  }
  async update(col, id, patch) {
    const arr = this.#col(col);
    const i = arr.findIndex((x) => x.id === id);
    if (i < 0) return null;
    arr[i] = { ...arr[i], ...structuredClone(patch), id };
    this.#persist();
    return structuredClone(arr[i]);
  }
  async remove(col, id) {
    const arr = this.#col(col);
    const i = arr.findIndex((x) => x.id === id);
    if (i < 0) return false;
    arr.splice(i, 1);
    this.#persist();
    return true;
  }
  /** Delete every doc whose fields equal all key/values in `match` ({} = all). */
  async removeWhere(col, match = {}) {
    const arr = this.#col(col);
    const keep = arr.filter((d) => !Object.entries(match).every(([k, v]) => d[k] === v));
    const n = arr.length - keep.length;
    this.data.collections[col] = keep;
    if (n) this.#persist();
    return n;
  }
  async getDoc(key) {
    return this.data.docs[key] ? structuredClone(this.data.docs[key]) : null;
  }
  async setDoc(key, value) {
    this.data.docs[key] = structuredClone(value);
    this.#persist();
    return value;
  }
  async close() {
    await this.flush();
  }
}

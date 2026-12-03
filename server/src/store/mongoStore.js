/**
 * MongoDB adapter with the same interface as FileStore.
 * Activated by setting MONGODB_URI. The `mongodb` driver is imported lazily.
 *
 * Ít collection, gom theo lĩnh vực (đúng 4 collection trong 1 database):
 *   meta      — doc đơn lẻ key-value (settings, meta, device, vaultCheck qua
 *               getDoc/setDoc) + providers (type='providers')
 *               + users đăng kí (type='user')
 *   shortcuts — riêng phím tắt (truy vấn/liệt kê nhiều, tách riêng cho rõ)
 *   workflows — workflows + executions + triggers (type='workflows' |
 *               'executions' | 'triggers')
 *   library   — notes + tasks + clipboard + conversations + activities +
 *               usage + vault (các item dạng danh sách, type=<tên loại>)
 * Mọi document đều mang field `type` + `id` để phân biệt trong collection gộp.
 */
export const COLLECTION_MAP = {
  providers: { collection: 'meta', type: 'providers' },
  users: { collection: 'meta', type: 'user' },
  shortcuts: { collection: 'shortcuts', type: 'shortcuts' },
  workflows: { collection: 'workflows', type: 'workflows' },
  executions: { collection: 'workflows', type: 'executions' },
  triggers: { collection: 'workflows', type: 'triggers' },
  notes: { collection: 'library', type: 'notes' },
  tasks: { collection: 'library', type: 'tasks' },
  clipboard: { collection: 'library', type: 'clipboard' },
  conversations: { collection: 'library', type: 'conversations' },
  activities: { collection: 'library', type: 'activities' },
  usage: { collection: 'library', type: 'usage' },
  vault: { collection: 'library', type: 'vault' },
  widgets: { collection: 'library', type: 'widgets' },
};

export function mapCollection(col) {
  return COLLECTION_MAP[col] || { collection: 'library', type: col };
}

const DOC_TYPE = '__doc'; // getDoc/setDoc records live in `meta`

export class MongoStore {
  kind = 'mongodb';
  /**
   * @param {string} uri
   * @param {string} dbName
   * @param {{db?: object}} [opts] inject a db-like object (tests)
   */
  constructor(uri, dbName, opts = {}) {
    this.uri = uri;
    this.dbName = dbName;
    this.db = opts.db || null;
  }

  async init() {
    if (!this.db) {
      const { MongoClient } = await import('mongodb');
      this.client = new MongoClient(this.uri, { serverSelectionTimeoutMS: 8000 });
      await this.client.connect();
      this.db = this.client.db(this.dbName);
    }
    // One unique index per grouped collection is enough for this app size.
    for (const name of ['meta', 'shortcuts', 'workflows', 'library']) {
      try {
        await this.db.collection(name).createIndex({ type: 1, id: 1 }, { unique: true });
      } catch {
        /* index is a safety net, not a startup requirement */
      }
    }
  }

  #col(col) {
    const { collection, type } = mapCollection(col);
    return { c: this.db.collection(collection), type };
  }
  #docCol() {
    return this.db.collection('meta');
  }
  static #strip(doc) {
    if (!doc) return null;
    const { _id, type, ...rest } = doc;
    return rest;
  }

  async list(col) {
    const { c, type } = this.#col(col);
    return c.find({ type }, { projection: { _id: 0, type: 0 } }).toArray();
  }
  async get(col, id) {
    const { c, type } = this.#col(col);
    return MongoStore.#strip(await c.findOne({ type, id }, { projection: { _id: 0, type: 0 } }));
  }
  async insert(col, doc) {
    const { c, type } = this.#col(col);
    await c.insertOne({ ...doc, type });
    return doc;
  }
  async update(col, id, patch) {
    const { c, type } = this.#col(col);
    const { id: _ignored, _id, type: _t, ...rest } = patch;
    const r = await c.findOneAndUpdate(
      { type, id },
      { $set: rest },
      { returnDocument: 'after', projection: { _id: 0, type: 0 } },
    );
    return r?.value !== undefined ? r.value : r; // driver v5 vs v6 return shape
  }
  async remove(col, id) {
    const { c, type } = this.#col(col);
    const r = await c.deleteOne({ type, id });
    return r.deletedCount > 0;
  }
  async removeWhere(col, match = {}) {
    const { c, type } = this.#col(col);
    const r = await c.deleteMany({ type, ...match });
    return r.deletedCount;
  }
  async getDoc(key) {
    const d = await this.#docCol().findOne({ type: DOC_TYPE, id: key });
    return d ? d.value : null;
  }
  async setDoc(key, value) {
    await this.#docCol().updateOne({ type: DOC_TYPE, id: key }, { $set: { value } }, { upsert: true });
    return value;
  }
  async close() {
    await this.client?.close();
  }
}

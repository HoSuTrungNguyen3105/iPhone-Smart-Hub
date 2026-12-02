/**
 * MongoDB adapter with the same interface as FileStore.
 * Activated by setting MONGODB_URI. The `mongodb` driver is imported lazily.
 */
export class MongoStore {
  kind = 'mongodb';
  constructor(uri, dbName) {
    this.uri = uri;
    this.dbName = dbName;
  }

  async init() {
    const { MongoClient } = await import('mongodb');
    this.client = new MongoClient(this.uri, { serverSelectionTimeoutMS: 8000 });
    await this.client.connect();
    this.db = this.client.db(this.dbName);
    this.docs = this.db.collection('_docs');
  }

  c(name) {
    return this.db.collection(name);
  }
  async list(col) {
    return this.c(col).find({}, { projection: { _id: 0 } }).toArray();
  }
  async get(col, id) {
    return this.c(col).findOne({ id }, { projection: { _id: 0 } });
  }
  async insert(col, doc) {
    await this.c(col).insertOne({ ...doc });
    return doc;
  }
  async update(col, id, patch) {
    const { id: _ignored, _id, ...rest } = patch;
    const r = await this.c(col).findOneAndUpdate(
      { id },
      { $set: rest },
      { returnDocument: 'after', projection: { _id: 0 } },
    );
    return r?.value !== undefined ? r.value : r; // driver v5 vs v6 return shape
  }
  async remove(col, id) {
    const r = await this.c(col).deleteOne({ id });
    return r.deletedCount > 0;
  }
  async removeWhere(col, match = {}) {
    const r = await this.c(col).deleteMany(match);
    return r.deletedCount;
  }
  async getDoc(key) {
    const d = await this.docs.findOne({ _id: key });
    return d ? d.value : null;
  }
  async setDoc(key, value) {
    await this.docs.updateOne({ _id: key }, { $set: { value } }, { upsert: true });
    return value;
  }
  async close() {
    await this.client?.close();
  }
}

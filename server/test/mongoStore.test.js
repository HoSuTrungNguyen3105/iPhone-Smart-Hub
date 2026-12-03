import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MongoStore, mapCollection } from '../src/store/mongoStore.js';

/** Minimal in-memory fake of the mongodb driver's Collection API. */
function fakeCollection() {
  const docs = [];
  const match = (d, q) => Object.entries(q).every(([k, v]) => d[k] === v);
  return {
    docs,
    async createIndex() { return 'ok'; },
    find(q) { return { toArray: async () => docs.filter((d) => match(d, q)).map((d) => ({ ...d })) }; },
    async findOne(q) { return docs.find((d) => match(d, q)) || null; },
    async insertOne(doc) { docs.push({ ...doc }); return { insertedId: 'x' }; },
    async findOneAndUpdate(q, upd) {
      const d = docs.find((x) => match(x, q));
      if (!d) return null;
      Object.assign(d, upd.$set);
      return { ...d };
    },
    async deleteOne(q) { const i = docs.findIndex((d) => match(d, q)); if (i < 0) return { deletedCount: 0 }; docs.splice(i, 1); return { deletedCount: 1 }; },
    async deleteMany(q) { const before = docs.length; for (let i = docs.length - 1; i >= 0; i--) if (match(docs[i], q)) docs.splice(i, 1); return { deletedCount: before - docs.length }; },
    async updateOne(q, upd, opts) {
      const d = docs.find((x) => match(x, q));
      if (d) Object.assign(d, upd.$set);
      else if (opts?.upsert) docs.push({ ...q, ...upd.$set });
      return { matchedCount: d ? 1 : 0 };
    },
  };
}

test('grouping: ít collection, gom theo lĩnh vực', () => {
  const cols = new Set(Object.values(mapAll()).map((m) => m.collection));
  function mapAll() {
    const out = {};
    for (const c of ['providers', 'users', 'shortcuts', 'workflows', 'executions', 'triggers', 'notes', 'tasks', 'clipboard', 'conversations', 'activities', 'usage', 'vault', 'widgets']) out[c] = mapCollection(c);
    return out;
  }
  assert.deepEqual([...cols].sort(), ['library', 'meta', 'shortcuts', 'workflows']);
  assert.equal(mapCollection('executions').collection, 'workflows');
  assert.equal(mapCollection('notes').collection, 'library');
  assert.equal(mapCollection('providers').collection, 'meta');
  // user đăng kí nằm chung collection meta (type='user'), không tạo collection mới
  assert.deepEqual(mapCollection('users'), { collection: 'meta', type: 'user' });
});

test('MongoStore: mọi loại dữ liệu nằm trong 4 collection, phân biệt bằng type', async () => {
  const byName = {};
  const db = { collection: (name) => (byName[name] ??= fakeCollection()) };
  const store = new MongoStore('mongodb://unused', 'iphone_smart_hub', { db });
  await store.init();

  await store.insert('shortcuts', { id: 's1', name: 'A' });
  await store.insert('workflows', { id: 'w1', name: 'W' });
  await store.insert('executions', { id: 'e1', workflowId: 'w1' });
  await store.insert('notes', { id: 'n1', title: 'N' });
  await store.insert('providers', { id: 'openai', enabled: true });
  await store.insert('users', { id: 'u1', email: 'a@b.c', role: 'admin' });

  assert.deepEqual(Object.keys(byName).sort(), ['library', 'meta', 'shortcuts', 'workflows']);
  assert.equal((await store.list('users')).length, 1);
  assert.equal((await store.get('users', 'u1')).email, 'a@b.c');
  assert.equal((await store.list('shortcuts')).length, 1);
  assert.equal((await store.list('workflows')).length, 1); // executions không lẫn vào workflows
  assert.equal((await store.list('executions'))[0].id, 'e1');
  assert.equal((await store.get('notes', 'n1')).title, 'N');
  assert.equal('type' in (await store.get('notes', 'n1')), false); // type là nội bộ, không lộ ra ngoài

  await store.update('notes', 'n1', { title: 'N2' });
  assert.equal((await store.get('notes', 'n1')).title, 'N2');
  assert.equal(await store.removeWhere('executions', {}), 1);
  assert.equal((await store.list('executions')).length, 0);
  assert.equal(await store.remove('shortcuts', 's1'), true);

  await store.setDoc('settings', { theme: 'light' });
  assert.deepEqual(await store.getDoc('settings'), { theme: 'light' });
  // settings doc và providers cùng ở meta nhưng không lẫn nhau
  assert.equal((await store.list('providers')).length, 1);
});

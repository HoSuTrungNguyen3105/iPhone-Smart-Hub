import { config } from '../config.js';
import { FileStore } from './fileStore.js';
import { MongoStore } from './mongoStore.js';

export async function createStore() {
  const store = config.mongoUri ? new MongoStore(config.mongoUri, config.mongoDb) : new FileStore(config.dataDir);
  await store.init();
  return store;
}

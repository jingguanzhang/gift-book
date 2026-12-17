import { CONFIG } from "../config/constants.js";

/**
 * 通用 IndexedDB 封装（兼容 GiftRegistryDB v1 结构）
 */
export class IndexedDbClient {
  constructor(dbName = CONFIG.DB_NAME, dbVersion = CONFIG.DB_VERSION) {
    this.dbName = dbName;
    this.dbVersion = dbVersion;
    /** @type {IDBDatabase|null} */
    this.db = null;
  }

  /**
   * 打开或初始化数据库
   * @returns {Promise<void>}
   */
  async init() {
    if (this.db) return;
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(this.dbName, this.dbVersion);

      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        this.db = request.result;
        resolve();
      };

      request.onupgradeneeded = (event) => {
        const db = event.target.result;
        if (!db.objectStoreNames.contains("events")) {
          db.createObjectStore("events", { keyPath: "id", autoIncrement: true });
        }
        if (!db.objectStoreNames.contains("gifts")) {
          const giftStore = db.createObjectStore("gifts", { keyPath: "id", autoIncrement: true });
          giftStore.createIndex("eventId", "eventId", { unique: false });
          giftStore.createIndex("byEventAndLevel", ["eventId", "guestLevelWeight", "levelUpdateTime", "id"], { unique: false });
        }
      };
    });
  }

  /**
   * 执行单个事务，等待事务或请求完成
   * @param {string|string[]} storeNames
   * @param {"readonly"|"readwrite"} mode
   * @param {(tx: IDBTransaction) => Promise<any>|void} runner
   */
  runTransaction(storeNames, mode, runner) {
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(storeNames, mode);
      let result;
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error("IndexedDB 事务已中止"));

      try {
        const maybePromise = runner(tx, (val) => {
          result = val;
        });
        if (maybePromise && typeof maybePromise.then === "function") {
          maybePromise.catch((err) => {
            try {
              tx.abort();
            } catch {}
            reject(err);
          });
        }
      } catch (err) {
        try {
          tx.abort();
        } catch {}
        reject(err);
      }
    });
  }

  add(storeName, data) {
    return this._request(storeName, "readwrite", (store) => store.add(data));
  }

  get(storeName, key) {
    return this._request(storeName, "readonly", (store) => store.get(key));
  }

  getAll(storeName) {
    return this._request(storeName, "readonly", (store) => store.getAll());
  }

  getAllByIndex(storeName, indexName, value) {
    return this._request(storeName, "readonly", (store) => store.index(indexName).getAll(value));
  }

  update(storeName, data) {
    return this._request(storeName, "readwrite", (store) => store.put(data));
  }

  delete(storeName, key) {
    return this._request(storeName, "readwrite", (store) => store.delete(key));
  }

  _request(storeName, mode, createRequest) {
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(storeName, mode);
      const store = tx.objectStore(storeName);
      const request = createRequest(store);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
}

import { compareGiftsByLevel } from "../domain/gift.js";

/**
 * gifts 表仓储（支持按索引读取与单事务批量写入/删除）
 */
export class GiftRepository {
  /**
   * @param {import("./indexedDb.js").IndexedDbClient} db
   */
  constructor(db) {
    this.db = db;
  }

  fetchByEvent(eventId) {
    return this.db.getAllByIndex("gifts", "eventId", eventId);
  }

  /**
   * 读取某事项全部礼金记录并按等级/更新时间/ID 排序
   * @param {number} eventId
   */
  async fetchOrderedByEvent(eventId) {
    // 直接使用 eventId 索引读取，避免历史记录缺少复合索引字段时被静默漏查
    const records = await this.fetchByEvent(eventId);
    records.sort(compareGiftsByLevel);
    return records;
  }

  create(gift) {
    return this.db.add("gifts", gift);
  }

  update(gift) {
    return this.db.update("gifts", gift);
  }

  delete(giftId) {
    return this.db.delete("gifts", giftId);
  }

  /**
   * 单事务删除某事项下的全部礼金记录
   * @param {number} eventId
   */
  deleteAllByEvent(eventId) {
    return this.db.runTransaction("gifts", "readwrite", (tx) => {
      const store = tx.objectStore("gifts");
      const index = store.index("eventId");
      const req = index.openKeyCursor(IDBKeyRange.only(eventId));
      req.onsuccess = (e) => {
        const cursor = e.target.result;
        if (cursor) {
          store.delete(cursor.primaryKey);
          cursor.continue();
        }
      };
    });
  }

  /**
   * 单事务批量导入礼金记录（可选先清空旧记录，保证原子性）
   * @param {number} eventId
   * @param {Array<object>} records
   * @param {boolean} [clearExisting=false]
   */
  bulkInsertForEvent(eventId, records, clearExisting = false) {
    return this.db.runTransaction("gifts", "readwrite", (tx) => {
      const store = tx.objectStore("gifts");
      const insertAll = () => {
        for (const rec of records) {
          store.add(rec);
        }
      };

      if (!clearExisting) {
        insertAll();
        return;
      }

      const index = store.index("eventId");
      const req = index.openKeyCursor(IDBKeyRange.only(eventId));
      req.onsuccess = (e) => {
        const cursor = e.target.result;
        if (cursor) {
          store.delete(cursor.primaryKey);
          cursor.continue();
        } else {
          insertAll();
        }
      };
    });
  }
}

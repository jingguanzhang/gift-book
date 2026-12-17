/**
 * events 表仓储
 */
export class EventRepository {
  /**
   * @param {import("./indexedDb.js").IndexedDbClient} db
   */
  constructor(db) {
    this.db = db;
  }

  fetchAll() {
    return this.db.getAll("events");
  }

  fetchById(eventId) {
    return this.db.get("events", eventId);
  }

  create(event) {
    return this.db.add("events", event);
  }

  update(event) {
    return this.db.update("events", event);
  }

  delete(eventId) {
    return this.db.delete("events", eventId);
  }
}

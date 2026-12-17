/**
 * 通用扩展注册表（导出器、统计筛选器等插件化注册）
 */
export class Registry {
  /**
   * @param {string} name
   */
  constructor(name) {
    this.name = name;
    this.items = new Map();
  }

  /**
   * @param {string} id
   * @param {any} entry
   */
  register(id, entry) {
    if (!id) throw new Error(`[Registry:${this.name}] 缺少注册 id`);
    this.items.set(id, entry);
    return this;
  }

  /**
   * @param {string} id
   */
  get(id) {
    return this.items.get(id);
  }

  /**
   * @param {string} id
   */
  has(id) {
    return this.items.has(id);
  }

  list() {
    return Array.from(this.items.values());
  }
}

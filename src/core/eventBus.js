/**
 * 轻量发布/订阅事件总线，用于解耦业务服务与视图/副屏同步
 */
export class EventBus {
  constructor() {
    /** @type {Map<string, Set<(payload?: any) => void>>} */
    this.listeners = new Map();
  }

  /**
   * 订阅事件，返回取消订阅函数
   * @param {string} event
   * @param {(payload?: any) => void} handler
   * @returns {() => void}
   */
  on(event, handler) {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event).add(handler);
    return () => this.off(event, handler);
  }

  /**
   * @param {string} event
   * @param {(payload?: any) => void} handler
   */
  off(event, handler) {
    this.listeners.get(event)?.delete(handler);
  }

  /**
   * @param {string} event
   * @param {any} [payload]
   */
  emit(event, payload) {
    const handlers = this.listeners.get(event);
    if (!handlers) return;
    for (const handler of Array.from(handlers)) {
      try {
        handler(payload);
      } catch (error) {
        console.error(`[EventBus] 事件 "${event}" 处理器执行失败:`, error);
      }
    }
  }
}

/** 语义化应用事件常量 */
export const APP_EVENTS = Object.freeze({
  EVENT_ENTERED: "event:entered",
  EVENT_UPDATED: "event:updated",
  EVENT_LEFT: "event:left",
  EVENT_STYLE_CHANGED: "event:styleChanged",
  GIFTS_CHANGED: "gifts:changed",
  GIFT_UPDATED: "gift:updated",
  TOTALS_CHANGED: "totals:changed",
  PAGE_CHANGED: "page:changed",
  EXPORT_STATE_CHANGED: "export:stateChanged",
});

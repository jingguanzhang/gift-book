/**
 * 集中式状态容器，避免模块间直接读写散落字段（变更通知统一由 EventBus 负责）
 */
export class Store {
  /**
   * @param {Record<string, any>} initialState
   */
  constructor(initialState) {
    this.state = { ...initialState };
  }

  /**
   * @param {string} key
   */
  get(key) {
    return this.state[key];
  }

  /**
   * 合并更新状态
   * @param {Record<string, any>} patch
   */
  setState(patch) {
    Object.assign(this.state, patch);
  }
}

/**
 * 创建主应用初始状态
 */
export function createAppStore() {
  return new Store({
    currentEvent: null,
    currentPassword: null,
    gifts: [],
    currentPage: 1,
    sessionVersion: 0,
    allDecrypted: false,
    isSpeechEnabled: true,
    totalAmountCache: 0,
    totalGiversCache: 0,
    statsCache: null,
    statsDirty: true,
    isExporting: false,
  });
}

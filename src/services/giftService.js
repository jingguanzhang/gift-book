import { CONFIG } from "../config/constants.js";
import { APP_EVENTS } from "../core/eventBus.js";
import { getCorrectionQuota } from "../domain/audit.js";
import { getItemsPerPage, isEventEnded, isOutOfEventTime } from "../domain/event.js";
import {
  buildGiftRecordForPersistence,
  compareGiftsByLevel,
  computeTotals,
  createGiftSnapshot,
  detectDuplicateGift,
  getGuestLevelName,
  searchGiftsByName,
  validateGiftInput,
  wrapEncryptedGift,
} from "../domain/gift.js";
import {
  buildGiftSlotLayout,
  clampPage,
  getGiftSlotCount,
  getInitialPage,
  getPageForIndex,
  getPageRange,
  getRecordIndexRangeForSlotPage,
} from "../domain/pagination.js";
import { computeStatistics } from "../domain/stats.js";
import { scheduleIdle, waitForIdle } from "../shared/env.js";
import { addAmount, fromCents, toCents } from "../shared/money.js";

/**
 * 礼金业务用例服务（零 DOM 依赖）
 * - 支持可取消的空闲分批解密
 * - 暴露 ensureDecrypted / ensureAllDecrypted 守卫避免未解密读取
 */
export class GiftService {
  /**
   * @param {{
   *   store: import("../core/store.js").Store,
   *   bus: import("../core/eventBus.js").EventBus,
   *   giftRepo: import("../infra/giftRepo.js").GiftRepository,
   *   crypto: import("../infra/crypto.js").CryptoAdapter,
   *   authService: import("./authService.js").AuthService,
   * }} deps
   */
  constructor({ store, bus, giftRepo, crypto, authService }) {
    this.store = store;
    this.bus = bus;
    this.giftRepo = giftRepo;
    this.crypto = crypto;
    this.authService = authService;
    this._followTailOnLoad = false;
  }

  _getSlotLayout(event = this.store.get("currentEvent")) {
    const pageSize = getItemsPerPage(event);
    return buildGiftSlotLayout(this.store.get("gifts"), pageSize);
  }

  /**
   * 加载当前事项的礼金记录，立即解密首屏页，其余交由空闲时段分批解密
   */
  async loadForCurrentEvent() {
    const event = this.store.get("currentEvent");
    const version = this.store.get("sessionVersion");
    if (!event) return;

    const rawRecords = await this.giftRepo.fetchOrderedByEvent(event.id);
    if (version !== this.store.get("sessionVersion")) return;

    const gifts = rawRecords.map(wrapEncryptedGift);
    const pageSize = getItemsPerPage(event);
    const ended = isEventEnded(event);
    const initialPage = getInitialPage(gifts.length, pageSize, ended);
    this._followTailOnLoad = !ended;

    this.store.setState({
      gifts,
      currentPage: initialPage,
      allDecrypted: gifts.length === 0,
      statsDirty: true,
    });

    const { start, end } = getPageRange(initialPage, pageSize, gifts.length);
    this._decryptRangeSync(start, end);
    const layout = this._getSlotLayout(event);
    if (this._followTailOnLoad && layout.totalPages > initialPage) {
      this.store.setState({ currentPage: layout.totalPages });
    }
    this._rebuildTotalsCache();

    this.bus.emit(APP_EVENTS.GIFTS_CHANGED, { reason: "load" });

    if (gifts.length > 0 && !this._checkAllDecrypted()) {
      scheduleIdle(() => this._decryptRemainingAsync(version));
    }
  }

  /**
   * 同步解密指定区间 [startIdx, endIdx)
   * @param {number} startIdx
   * @param {number} endIdx
   * @returns {number} 实际新解密的条数
   */
  _decryptRangeSync(startIdx, endIdx) {
    if (this.store.get("allDecrypted")) return 0;
    const gifts = this.store.get("gifts");
    const password = this.store.get("currentPassword");
    if (!password) return 0;

    const start = Math.max(0, startIdx);
    const end = Math.min(endIdx, gifts.length);
    let decryptedCount = 0;

    for (let i = start; i < end; i++) {
      const record = gifts[i];
      if (record && record._needsDecrypt) {
        record.data = record.encryptedData ? this.crypto.decrypt(record.encryptedData, password) : null;
        record._needsDecrypt = false;
        record.encryptedData = null; // 释放密文内存，写回时重新加密
        decryptedCount++;
      }
    }

    if (decryptedCount > 0) {
      this._checkAllDecrypted();
    }
    return decryptedCount;
  }

  _checkAllDecrypted() {
    const gifts = this.store.get("gifts");
    const done = gifts.every((g) => !g._needsDecrypt);
    if (done && !this.store.get("allDecrypted")) {
      this.store.setState({ allDecrypted: true });
    }
    return done;
  }

  _countTotalSlots(gifts) {
    let total = 0;
    for (const g of gifts) {
      total += getGiftSlotCount(g?.data);
    }
    return total;
  }

  /**
   * 浏览器空闲时分批解密剩余记录（切换事项自动中止）
   * @param {number} version
   */
  async _decryptRemainingAsync(version) {
    const batchSize = CONFIG.DECRYPT_BATCH_SIZE;
    let cursor = 0;

    while (true) {
      if (version !== this.store.get("sessionVersion") || this.store.get("allDecrypted")) {
        return;
      }
      const gifts = this.store.get("gifts");
      if (cursor >= gifts.length) break;

      const prevSlots = this._countTotalSlots(gifts);
      const decryptedCount = this._decryptRangeSync(cursor, cursor + batchSize);
      const nextSlots = decryptedCount > 0 ? this._countTotalSlots(gifts) : prevSlots;
      cursor += batchSize;

      await waitForIdle();

      if (version !== this.store.get("sessionVersion")) return;

      if (decryptedCount > 0) {
        this._rebuildTotalsCache();
        if (nextSlots !== prevSlots) {
          const event = this.store.get("currentEvent");
          if (event) {
            const pageSize = getItemsPerPage(event);
            const totalPages = Math.ceil(nextSlots / pageSize) || 1;
            const nextPage = this._followTailOnLoad ? totalPages : clampPage(this.store.get("currentPage"), nextSlots, pageSize);
            this.store.setState({ currentPage: nextPage });
          }
          this.bus.emit(APP_EVENTS.GIFTS_CHANGED, { reason: "decrypt-layout" });
        } else {
          this.bus.emit(APP_EVENTS.TOTALS_CHANGED, { reason: "decrypt-batch" });
        }
      }
    }

    if (version === this.store.get("sessionVersion")) {
      this._checkAllDecrypted();
    }
  }

  /**
   * 守卫：确保指定区间已解密（分批让出主线程，避免海量数据卡死 UI）
   * @param {number} startIdx
   * @param {number} endIdx
   */
  async ensureRangeDecrypted(startIdx, endIdx) {
    if (this.store.get("allDecrypted")) return;
    const version = this.store.get("sessionVersion");
    const batchSize = CONFIG.DECRYPT_BATCH_SIZE;
    let changed = false;

    for (let i = Math.max(0, startIdx); i < endIdx; i += batchSize) {
      if (version !== this.store.get("sessionVersion")) return;
      const count = this._decryptRangeSync(i, Math.min(i + batchSize, endIdx));
      if (count > 0) {
        changed = true;
        await waitForIdle();
      }
    }

    if (changed && version === this.store.get("sessionVersion")) {
      this._rebuildTotalsCache();
      this.bus.emit(APP_EVENTS.TOTALS_CHANGED, { reason: "ensure-decrypt" });
    }
  }

  /**
   * 守卫：确保当前事项全部记录已解密（供导出/打印/统计/搜索/查重调用）
   */
  async ensureAllDecrypted() {
    if (this.store.get("allDecrypted")) return;
    const gifts = this.store.get("gifts");
    await this.ensureRangeDecrypted(0, gifts.length);
    this._checkAllDecrypted();
  }

  ensureCurrentPageDecrypted() {
    const event = this.store.get("currentEvent");
    if (!event) return;
    const layout = this._getSlotLayout(event);
    const { start, end } = getRecordIndexRangeForSlotPage(layout, this.store.get("currentPage"));
    const count = this._decryptRangeSync(start, end);
    if (count > 0) {
      this._rebuildTotalsCache();
    }
  }

  _rebuildTotalsCache() {
    const { totalAmount, totalGivers } = computeTotals(this.store.get("gifts"));
    this.store.setState({
      totalAmountCache: totalAmount,
      totalGiversCache: totalGivers,
      statsDirty: true,
    });
  }

  /**
   * 获取（或重算）统计汇总
   */
  async getStatistics() {
    await this.ensureAllDecrypted();
    if (this.store.get("statsDirty") || !this.store.get("statsCache")) {
      const stats = computeStatistics(this.store.get("gifts"));
      this.store.setState({ statsCache: stats, statsDirty: false });
      return stats;
    }
    return this.store.get("statsCache");
  }

  /**
   * 翻页
   * @param {number} delta
   */
  changePage(delta) {
    const event = this.store.get("currentEvent");
    if (!event) return;
    const { totalPages } = this._getSlotLayout(event);
    const nextPage = this.store.get("currentPage") + delta;
    if (nextPage >= 1 && nextPage <= totalPages) {
      this.goToPage(nextPage);
    }
  }

  /**
   * 跳转到指定页
   * @param {number} page
   */
  goToPage(page) {
    const event = this.store.get("currentEvent");
    if (!event) return false;
    const { totalPages } = this._getSlotLayout(event);
    if (!Number.isInteger(page) || page < 1 || page > totalPages) return false;
    this._followTailOnLoad = false;
    if (page === this.store.get("currentPage")) return true;

    this.store.setState({ currentPage: page });
    this.ensureCurrentPageDecrypted();
    this.bus.emit(APP_EVENTS.PAGE_CHANGED, { page });
    return true;
  }

  /**
   * 每页条数变更后修正当前页并触发重绘
   */
  reconcilePageAfterResize() {
    const event = this.store.get("currentEvent");
    if (!event) return;
    const { totalSlots } = this._getSlotLayout(event);
    const nextPage = clampPage(this.store.get("currentPage"), totalSlots, getItemsPerPage(event));
    this.store.setState({ currentPage: nextPage });
    this.ensureCurrentPageDecrypted();
    this.bus.emit(APP_EVENTS.GIFTS_CHANGED, { reason: "resize" });
  }

  /**
   * 校验录入数据并检查重名/重复金额
   */
  async prepareGiftSubmission({ name, amountStr, type, remarkData }) {
    const validation = validateGiftInput({ name, amountStr, type, remarkData });
    if (!validation.valid) return { ok: false, error: validation.error };

    await this.ensureAllDecrypted();
    const { nameExists, exactMatchExists } = detectDuplicateGift(this.store.get("gifts"), name, validation.amount);
    return {
      ok: true,
      amount: validation.amount,
      nameExists,
      exactMatchExists,
    };
  }

  /**
   * 新增礼金记录（超期需验证管理密码）
   */
  async addGift({ name, amount, type, remarkData, guestLevel = 0 }) {
    const event = this.store.get("currentEvent");
    const password = this.store.get("currentPassword");
    if (!event || !password) return { ok: false, error: "当前未打开事项。" };

    if (isOutOfEventTime(event)) {
      const verified = await this.authService.verify({
        title: "礼金补录",
        message: "当前已超出有效录入时间,请输入管理密码进行补录。",
        forceVerify: false,
      });
      if (verified === null) return { ok: false, cancelled: true };
    }

    try {
      const fullData = {
        name,
        amount,
        type,
        remarkData,
        timestamp: new Date().toISOString(),
        guestLevel,
      };
      const encryptedData = this.crypto.encrypt(fullData, password);
      const id = await this.giftRepo.create({
        eventId: event.id,
        encryptedData,
        guestLevelWeight: guestLevel,
        levelUpdateTime: 0,
      });

      const newRecord = {
        id,
        eventId: event.id,
        encryptedData,
        guestLevelWeight: guestLevel,
        levelUpdateTime: 0,
        data: fullData,
        _needsDecrypt: false,
      };

      const gifts = this.store.get("gifts");
      gifts.push(newRecord);
      gifts.sort(compareGiftsByLevel);

      const newIndex = gifts.findIndex((g) => g.id === id);
      const layout = this._getSlotLayout(event);
      const nextPage =
        newIndex !== -1 ? getPageForIndex(layout.recordSlotStart[newIndex], getItemsPerPage(event)) : this.store.get("currentPage");

      this.store.setState({
        currentPage: nextPage,
        totalAmountCache: addAmount(this.store.get("totalAmountCache"), amount),
        totalGiversCache: this.store.get("totalGiversCache") + 1,
        statsDirty: true,
      });

      this.ensureCurrentPageDecrypted();
      this.bus.emit(APP_EVENTS.GIFTS_CHANGED, { reason: "add", giftId: id });
      return { ok: true, gift: newRecord, index: newIndex };
    } catch (error) {
      console.error("[GiftService] 录入失败:", error);
      return { ok: false, error: "录入失败，请重试。" };
    }
  }

  /**
   * 更新礼金字段（姓名纠错 / 金额调整 / 备注修改）
   * @param {number} giftIndex
   * @param {Record<string, any>} newFields
   * @param {string} changeLog
   * @param {"correction"|"remark"} updateType
   */
  async updateGift(giftIndex, newFields, changeLog, updateType) {
    const event = this.store.get("currentEvent");
    const password = this.store.get("currentPassword");
    const gifts = this.store.get("gifts");
    const record = gifts[giftIndex];
    if (!event || !password || !record?.data) return { ok: false, error: "记录不存在。" };
    if (record.data.abolished) return { ok: false, error: "已作废记录不可修改。" };

    const currentData = record.data;
    const changedFields = Object.keys(newFields || {}).filter(
      (key) => Object.prototype.hasOwnProperty.call(currentData, key) && JSON.stringify(currentData[key]) !== JSON.stringify(newFields[key])
    );

    // 领域额度双重校验
    const quota = getCorrectionQuota(currentData);
    if (updateType === "correction") {
      if (changedFields.includes("name") && !quota.canCorrectName) {
        return { ok: false, error: "该礼金姓名纠错次数已达上限。" };
      }
      if (changedFields.includes("amount") && !quota.canModifyAmount) {
        return { ok: false, error: "该礼金金额已修改过，无法再次调整。" };
      }
      const forceVerify = changedFields.includes("name") || changedFields.includes("amount");
      const verified = await this.authService.verify({
        title: "修改确认",
        message: "如要调整礼金信息，请输入管理员密码。",
        forceVerify,
      });
      if (verified === null) return { ok: false, cancelled: true };
    } else if (updateType === "remark" && isOutOfEventTime(event)) {
      const verified = await this.authService.verify({
        title: "备注记录",
        message: "当前已超过有效录入时间，请输入管理员密码后继续修改备注。",
        forceVerify: false,
      });
      if (verified === null) return { ok: false, cancelled: true };
    }

    const oldAmount = currentData.amount;
    const oldSlots = getGiftSlotCount(currentData);
    const now = new Date().toISOString();
    const historyEntry = {
      timestamp: now,
      changeLog,
      snapshot: createGiftSnapshot(currentData),
      type: updateType,
      changedFields,
    };

    const updatedData = {
      ...currentData,
      ...newFields,
      timestamp: now,
      history: Array.isArray(currentData.history) ? [...currentData.history, historyEntry] : [historyEntry],
    };

    try {
      const encryptedData = this.crypto.encrypt(updatedData, password);
      await this.giftRepo.update(buildGiftRecordForPersistence(record, { encryptedData }));

      record.data = updatedData;
      record.encryptedData = encryptedData;

      const deltaCents = toCents(updatedData.amount) - toCents(oldAmount);
      const layoutChanged = getGiftSlotCount(updatedData) !== oldSlots;
      const patch = { statsDirty: true };
      if (deltaCents !== 0) {
        patch.totalAmountCache = fromCents(toCents(this.store.get("totalAmountCache")) + deltaCents);
      }
      if (layoutChanged) {
        const layout = this._getSlotLayout(event);
        patch.currentPage = clampPage(this.store.get("currentPage"), layout.totalSlots, getItemsPerPage(event));
      }
      this.store.setState(patch);

      this.bus.emit(APP_EVENTS.GIFT_UPDATED, { giftIndex, record, amountChanged: deltaCents !== 0, layoutChanged });
      return { ok: true, record };
    } catch (error) {
      console.error("[GiftService] 更新记录失败:", error);
      return { ok: false, error: "更新记录失败，请稍后重试" };
    }
  }

  /**
   * 修改宾客等级（支持短时免密，更新后重排并跳转至新页）
   */
  async updateGuestLevel(giftIndex, newLevel) {
    const event = this.store.get("currentEvent");
    const password = this.store.get("currentPassword");
    const gifts = this.store.get("gifts");
    const record = gifts[giftIndex];
    if (!event || !password || !record?.data) return { ok: false, error: "记录不存在。" };

    const oldLevel = record.data.guestLevel !== undefined ? record.data.guestLevel : 0;
    if (newLevel === oldLevel) return { ok: true, newIndex: giftIndex, unchanged: true };

    const oldLevelName = getGuestLevelName(oldLevel);
    const newLevelName = getGuestLevelName(newLevel);

    const verified = await this.authService.verify({
      title: "修改宾客等级",
      message: `即将把 "${record.data.name}" 从 "${oldLevelName}" 修改为 "${newLevelName}"`,
      forceVerify: false,
    });
    if (verified === null) return { ok: false, cancelled: true };

    try {
      const now = new Date().toISOString();
      const levelUpdateTime = Date.now();
      const historyEntry = {
        timestamp: now,
        changeLog: `将宾客等级从 "${oldLevelName}" 修改为 "${newLevelName}"`,
        snapshot: createGiftSnapshot(record.data),
        type: "levelChange",
      };

      const updatedData = {
        ...record.data,
        guestLevel: newLevel,
        timestamp: now,
        history: Array.isArray(record.data.history) ? [...record.data.history, historyEntry] : [historyEntry],
      };

      const encryptedData = this.crypto.encrypt(updatedData, password);
      await this.giftRepo.update(
        buildGiftRecordForPersistence(record, {
          encryptedData,
          guestLevelWeight: newLevel,
          levelUpdateTime,
        })
      );

      const targetId = record.id;
      record.data = updatedData;
      record.encryptedData = encryptedData;
      record.guestLevelWeight = newLevel;
      record.levelUpdateTime = levelUpdateTime;
      gifts.sort(compareGiftsByLevel);

      const newIndex = gifts.findIndex((g) => g.id === targetId);
      const layout = this._getSlotLayout(event);
      const nextPage =
        newIndex !== -1 ? getPageForIndex(layout.recordSlotStart[newIndex], getItemsPerPage(event)) : this.store.get("currentPage");
      this.store.setState({ currentPage: nextPage, statsDirty: true });

      this.ensureCurrentPageDecrypted();
      this.bus.emit(APP_EVENTS.GIFTS_CHANGED, { reason: "level" });
      return { ok: true, newIndex, newLevelName };
    } catch (error) {
      console.error("[GiftService] 更新等级失败:", error);
      return { ok: false, error: "等级更新失败，请重试。" };
    }
  }

  /**
   * 软删除（作废）礼金记录（需强制校验管理员密码）
   */
  async abolishGift(giftIndex, reason) {
    const event = this.store.get("currentEvent");
    const password = this.store.get("currentPassword");
    const gifts = this.store.get("gifts");
    const record = gifts[giftIndex];
    if (!event || !password || !record?.data) return { ok: false, error: "记录不存在。" };
    if (record.data.abolished) return { ok: false, info: "该记录已被作废。" };

    const trimmedReason = String(reason || "").trim();
    if (!trimmedReason) return { ok: false, error: "请填写作废理由。" };

    const verified = await this.authService.verify({
      title: "作废确认",
      message: `即将作废 "${record.data.name}" 的礼金记录。请输入管理密码以继续。`,
      forceVerify: true,
    });
    if (verified === null) return { ok: false, cancelled: true };

    try {
      const amountToAbolish = record.data.amount;
      const now = new Date().toISOString();
      const historyEntry = {
        timestamp: now,
        changeLog: `该记录已作废。，理由：${trimmedReason}`,
        snapshot: createGiftSnapshot(record.data),
        type: "abolish",
      };

      const updatedData = {
        ...record.data,
        abolished: true,
        abolishReason: trimmedReason,
        abolishTime: now,
        timestamp: now,
        history: Array.isArray(record.data.history) ? [...record.data.history, historyEntry] : [historyEntry],
      };

      const encryptedData = this.crypto.encrypt(updatedData, password);
      await this.giftRepo.update(buildGiftRecordForPersistence(record, { encryptedData }));

      record.data = updatedData;
      record.encryptedData = encryptedData;

      this.store.setState({
        totalAmountCache: fromCents(toCents(this.store.get("totalAmountCache")) - toCents(amountToAbolish)),
        totalGiversCache: Math.max(0, this.store.get("totalGiversCache") - 1),
        statsDirty: true,
      });

      this.bus.emit(APP_EVENTS.GIFTS_CHANGED, { reason: "abolish", giftIndex });
      return { ok: true };
    } catch (error) {
      console.error("[GiftService] 作废失败:", error);
      return { ok: false, error: "作废操作时发生未知错误，请重试。" };
    }
  }

  /**
   * 按姓名关键字搜索（自动确保全部解密）
   */
  async searchByName(keyword) {
    await this.ensureAllDecrypted();
    return searchGiftsByName(this.store.get("gifts"), keyword);
  }
}

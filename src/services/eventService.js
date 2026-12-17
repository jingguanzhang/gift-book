import { DEFAULT_PRINT_OPTIONS } from "../config/constants.js";
import { APP_EVENTS } from "../core/eventBus.js";
import { isEventEnded, isValidEventTimeRange, mergePrintOptions, stripLegacyLocalFonts } from "../domain/event.js";

/**
 * 事项生命周期用例服务（零 DOM 依赖）
 */
export class EventService {
  /**
   * @param {{
   *   store: import("../core/store.js").Store,
   *   bus: import("../core/eventBus.js").EventBus,
   *   eventRepo: import("../infra/eventRepo.js").EventRepository,
   *   giftRepo: import("../infra/giftRepo.js").GiftRepository,
   *   assetCache: import("../infra/imageCache.js").EventAssetCache,
   *   sessionStorage: import("../infra/storage.js").SessionStorage,
   *   crypto: import("../infra/crypto.js").CryptoAdapter,
   *   authService: import("./authService.js").AuthService,
   *   giftService: import("./giftService.js").GiftService,
   * }} deps
   */
  constructor({ store, bus, eventRepo, giftRepo, assetCache, sessionStorage, crypto, authService, giftService }) {
    this.store = store;
    this.bus = bus;
    this.eventRepo = eventRepo;
    this.giftRepo = giftRepo;
    this.assetCache = assetCache;
    this.sessionStorage = sessionStorage;
    this.crypto = crypto;
    this.authService = authService;
    this.giftService = giftService;
  }

  listEvents() {
    return this.eventRepo.fetchAll();
  }

  _resetSessionState(event = null, password = null) {
    this.store.setState({
      sessionVersion: this.store.get("sessionVersion") + 1,
      currentEvent: event,
      currentPassword: password,
      gifts: [],
      currentPage: 1,
      allDecrypted: false,
      totalAmountCache: 0,
      totalGiversCache: 0,
      statsCache: null,
      statsDirty: true,
    });
  }

  /**
   * 尝试从 sessionStorage 恢复上次打开的事项
   * @returns {Promise<{ restored: boolean, shouldNotifyEnded?: boolean }>}
   */
  async restoreSession() {
    const saved = this.sessionStorage.load();
    if (!saved) return { restored: false };

    try {
      const freshEvent = await this.eventRepo.fetchById(saved.event.id);
      const event = freshEvent || saved.event;
      if (freshEvent && this.crypto.hash(saved.password) !== freshEvent.passwordHash) {
        this.sessionStorage.clear();
        return { restored: false };
      }
      const { shouldNotifyEnded } = await this.enterEvent(event, saved.password);
      return { restored: true, shouldNotifyEnded };
    } catch (error) {
      console.error("[EventService] 恢复会话失败:", error);
      this.sessionStorage.clear();
      return { restored: false };
    }
  }

  /**
   * 验证密码并解锁指定事项
   * @param {number} eventId
   * @returns {Promise<{ ok: boolean, error?: string, cancelled?: boolean, shouldNotifyEnded?: boolean }>}
   */
  async unlockEvent(eventId) {
    const event = await this.eventRepo.fetchById(eventId);
    if (!event) return { ok: false, error: "未找到该事项。" };

    const password = await this.authService.verify({
      title: "输入管理密码",
      expectedHash: event.passwordHash,
      eventId: event.id,
      forceVerify: true,
    });
    if (password === null) return { ok: false, cancelled: true };

    const { shouldNotifyEnded } = await this.enterEvent(event, password);
    return { ok: true, shouldNotifyEnded };
  }

  /**
   * 创建新事项并直接进入
   * @param {{ name: string, startDateTime: string, endDateTime: string, password: string, theme: string, voiceName: string, recorder: string }} payload
   */
  async createEvent({ name, startDateTime, endDateTime, password, theme, voiceName, recorder }) {
    if (!name || !password || !startDateTime || !endDateTime) {
      return { ok: false, error: "请填写所有必填项。" };
    }
    if (!isValidEventTimeRange(startDateTime, endDateTime)) {
      return { ok: false, error: "开始时间必须早于结束时间。" };
    }

    const newEvent = {
      name,
      startDateTime,
      endDateTime,
      passwordHash: this.crypto.hash(password),
      theme,
      voiceName,
      coverType: "default",
      recorder: recorder || "",
      minSpeechAmount: 0,
      printOptions: { ...DEFAULT_PRINT_OPTIONS },
    };

    try {
      const id = await this.eventRepo.create(newEvent);
      await this.enterEvent({ ...newEvent, id }, password);
      return { ok: true };
    } catch (error) {
      console.error("[EventService] 创建事项失败:", error);
      return { ok: false, error: "创建事项失败，请重试。" };
    }
  }

  /**
   * 激活事项会话并加载礼金数据
   * @param {object} rawEvent
   * @param {string} password
   */
  async enterEvent(rawEvent, password) {
    const event = {
      ...rawEvent,
      printOptions: mergePrintOptions(rawEvent.printOptions),
    };
    this._resetSessionState(event, password);

    this.sessionStorage.save(event, password);

    const shouldNotifyEnded = isEventEnded(event) && !this.sessionStorage.hasEndedNotified(event.id);
    if (shouldNotifyEnded) {
      this.sessionStorage.markEndedNotified(event.id);
    }

    this.bus.emit(APP_EVENTS.EVENT_ENTERED, { event });
    await this.giftService.loadForCurrentEvent();
    return { shouldNotifyEnded };
  }

  /**
   * 退出当前事项（递增 sessionVersion 以取消后台解密）
   */
  leaveEvent() {
    const prevEvent = this.store.get("currentEvent");
    this.sessionStorage.clear();
    if (prevEvent?.id != null) {
      this.authService.clearCache(prevEvent.id);
    }

    this._resetSessionState();
    this.bus.emit(APP_EVENTS.EVENT_LEFT, { previousEventId: prevEvent?.id ?? null });
  }

  /**
   * 更新事项基础设置（若修改起止时间则强制校验管理密码）
   * @param {{ name: string, startDateTime: string, endDateTime: string, voiceName: string, recorder: string, minSpeechAmount: number, hidePrivacy: boolean, pdfEngine: string }} patch
   */
  async updateEventSettings(patch) {
    const current = this.store.get("currentEvent");
    if (!current) return { ok: false, error: "当前未打开事项。" };

    const name = String(patch.name || "").trim();
    if (!name) return { ok: false, error: "事项名称不能为空。" };
    if (!isValidEventTimeRange(patch.startDateTime, patch.endDateTime)) {
      return { ok: false, error: "开始时间必须早于结束时间。" };
    }

    const datesChanged = patch.startDateTime !== current.startDateTime || patch.endDateTime !== current.endDateTime;
    if (datesChanged) {
      const password = await this.authService.verify({
        title: "密码验证",
        message: "修改事项的起止日期，请输入管理密码以确认。",
        forceVerify: true,
      });
      if (password === null) {
        return { ok: false, cancelled: true, info: "已取消验证，修改未保存。" };
      }
    }

    const updated = stripLegacyLocalFonts({
      ...current,
      name,
      startDateTime: patch.startDateTime,
      endDateTime: patch.endDateTime,
      voiceName: patch.voiceName || "",
      recorder: String(patch.recorder || "").trim(),
      minSpeechAmount: Math.max(0, parseFloat(patch.minSpeechAmount) || 0),
      hidePrivacy: Boolean(patch.hidePrivacy),
      printOptions: {
        ...mergePrintOptions(current.printOptions),
        pdfEngine: patch.pdfEngine || "browser",
      },
    });

    try {
      await this.persistCurrentEvent(updated);
      return { ok: true, event: updated };
    } catch (error) {
      console.error("[EventService] 保存事项设置失败:", error);
      return { ok: false, error: "事项设置保存失败，请重试。" };
    }
  }

  /**
   * 持久化当前事项字段更新（供 StyleService / BackupService / ExportService 共用）
   * @param {object} updatedEvent
   */
  async persistCurrentEvent(updatedEvent) {
    const compact = stripLegacyLocalFonts(updatedEvent);
    await this.eventRepo.update(compact);
    this.store.setState({ currentEvent: compact });
    this.sessionStorage.save(compact, this.store.get("currentPassword"));
    this.bus.emit(APP_EVENTS.EVENT_UPDATED, { event: compact });
    return compact;
  }

  /**
   * 校验密码并永久删除当前事项（含所有礼金记录与缓存封面/背景图）
   * @param {{ message: string, forceVerify: boolean }} options
   */
  async deleteCurrentEvent({ message, forceVerify }) {
    const current = this.store.get("currentEvent");
    if (!current) return { ok: false, cancelled: true };

    const password = await this.authService.verify({
      title: "删除确认",
      message,
      forceVerify,
    });
    if (password === null) return { ok: false, cancelled: true };

    try {
      const eventId = current.id;
      const eventName = current.name;
      await this.giftRepo.deleteAllByEvent(eventId);
      await this.eventRepo.delete(eventId);
      await this.assetCache.deleteAllForEvent(eventId);
      this.leaveEvent();
      return { ok: true, eventName };
    } catch (error) {
      console.error("[EventService] 删除事项失败:", error);
      return { ok: false, error: "删除失败，请重试。" };
    }
  }
}

import { APP_EVENTS } from "../core/eventBus.js";
import { clampItemsPerPage, mergePrintOptions } from "../domain/event.js";
import { buildCustomStyleDiff } from "../domain/style.js";

/**
 * 礼簿自定义样式与图片资源用例服务（零 DOM 依赖）
 */
export class StyleService {
  /**
   * @param {{
   *   store: import("../core/store.js").Store,
   *   bus: import("../core/eventBus.js").EventBus,
   *   assetCache: import("../infra/imageCache.js").EventAssetCache,
   *   localFonts: import("../infra/localFonts.js").LocalFontsAdapter,
   *   eventService: import("./eventService.js").EventService,
   *   giftService: import("./giftService.js").GiftService,
   * }} deps
   */
  constructor({ store, bus, assetCache, localFonts, eventService, giftService }) {
    this.store = store;
    this.bus = bus;
    this.assetCache = assetCache;
    this.localFonts = localFonts;
    this.eventService = eventService;
    this.giftService = giftService;
  }

  /**
   * 加载当前事项已保存的封面/背景图临时 URL 及自定义 PDF 字体信息（调用方负责释放图片 URL）
   */
  async loadCurrentAssetUrls() {
    const event = this.store.get("currentEvent");
    if (!event) return { bgUrl: null, coverUrl: null, customFontName: "" };
    const [bgUrl, coverUrl, hasFont] = await Promise.all([
      this.assetCache.getBackgroundUrl(event.id),
      event.coverType === "custom" ? this.assetCache.getCoverUrl(event.id) : Promise.resolve(null),
      this.assetCache.hasPdfFont ? this.assetCache.hasPdfFont(event.id) : Promise.resolve(false),
    ]);
    return { bgUrl, coverUrl, customFontName: hasFont ? event.customPdfFontName || "已上传字体文件" : "" };
  }

  /**
   * 查询本机字体列表并缓存在内存中
   */
  async loadLocalFonts() {
    return this.localFonts.loadFonts();
  }

  getCachedFonts() {
    return this.localFonts.getCachedList();
  }

  /**
   * 保存样式、图片资源、打印附页选项与每页条数
   * @param {{
   *   bgFile: File|null,
   *   bgRemoved: boolean,
   *   coverFile: File|null,
   *   coverRemoved: boolean,
   *   coverCustom: boolean,
   *   printOptions: { printCover: boolean, showCoverTitle: boolean, printAppendix: boolean, printSummary: boolean, printEndPage: boolean },
   *   styleValues: Record<string, any>,
   *   itemsPerPage: number|string,
   * }} payload
   */
  async saveStyleSettings(payload) {
    const event = this.store.get("currentEvent");
    if (!event) return { ok: false, error: "当前未打开事项。" };

    try {
      // 1. 背景图（严格检查缓存保存结果）
      if (payload.bgFile) {
        const res = await this.assetCache.saveBackground(event.id, payload.bgFile);
        if (!res.ok) return { ok: false, error: `背景图：${res.reason}` };
      } else if (payload.bgRemoved) {
        await this.assetCache.deleteBackground(event.id);
      }

      // 2. 封面图
      let nextCoverType = payload.coverCustom ? "custom" : "default";
      if (nextCoverType === "custom" && !payload.coverFile && payload.coverRemoved) {
        nextCoverType = "default";
      }

      if (payload.coverFile) {
        const res = await this.assetCache.saveCover(event.id, payload.coverFile);
        if (!res.ok) return { ok: false, error: `封面图：${res.reason}` };
        nextCoverType = "custom";
      } else if (nextCoverType === "default") {
        await this.assetCache.deleteCover(event.id);
      }

      // 2.5 自定义 PDF 兜底字体（.ttf / .otf）
      let nextPdfFontName = event.customPdfFontName || "";
      let fontPersisted;
      if (payload.fontFile) {
        const lowerName = String(payload.fontFile.name || "").toLowerCase();
        if (!lowerName.endsWith(".ttf") && !lowerName.endsWith(".otf")) {
          return { ok: false, error: "PDF 兜底字体仅支持 .ttf 或 .otf 格式。" };
        }
        const res = await this.assetCache.savePdfFont(event.id, payload.fontFile);
        if (!res.ok) return { ok: false, error: `PDF 字体：${res.reason}` };
        nextPdfFontName = payload.fontFile.name || "自定义字体.ttf";
        fontPersisted = res.persisted;
      } else if (payload.fontRemoved) {
        if (this.assetCache.deletePdfFont) await this.assetCache.deletePdfFont(event.id);
        nextPdfFontName = "";
      }

      // 3. 文字样式 diff（附带已选字体的 fontFamily，供刷新后 CSS 直接生效）
      const familyMap = new Map(this.localFonts.getFamilyMap());
      const prevStyle = event.customStyle || {};
      if (Array.isArray(prevStyle.localFonts)) {
        for (const f of prevStyle.localFonts) {
          if (f.postscriptName && f.family && !familyMap.has(f.postscriptName)) {
            familyMap.set(f.postscriptName, f.family);
          }
        }
      }
      for (const [k, v] of Object.entries(prevStyle)) {
        if (v?.font && v?.fontFamily && !familyMap.has(v.font)) {
          familyMap.set(v.font, v.fontFamily);
        }
      }

      const nextStyle = buildCustomStyleDiff(event.theme, payload.styleValues, familyMap);
      const nextItemsPerPage = clampItemsPerPage(payload.itemsPerPage);
      const nextPrintOptions = {
        ...mergePrintOptions(event.printOptions),
        ...payload.printOptions,
        pdfEngine: event.printOptions?.pdfEngine || "browser",
      };

      const updated = {
        ...event,
        itemsPerPage: nextItemsPerPage,
        customStyle: nextStyle,
        coverType: nextCoverType,
        customPdfFontName: nextPdfFontName,
        printOptions: nextPrintOptions,
      };

      await this.eventService.persistCurrentEvent(updated);
      this.bus.emit(APP_EVENTS.EVENT_STYLE_CHANGED, { event: updated });
      this.giftService.reconcilePageAfterResize();
      return { ok: true, event: updated, fontPersisted };
    } catch (error) {
      console.error("[StyleService] 保存样式失败:", error);
      return { ok: false, error: "保存失败，请重试" };
    }
  }
}

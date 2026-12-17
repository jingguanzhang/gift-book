import { CONFIG } from "../../config/constants.js";
import { APP_EVENTS } from "../../core/eventBus.js";
import { mergePrintOptions } from "../../domain/event.js";
import { computeTotals } from "../../domain/gift.js";
import { isMobile } from "../../shared/env.js";

/**
 * 导出与打印调度服务（基于 Registry 分派，内置解密守卫、防重入与分批计算）
 */
export class ExportService {
  /**
   * @param {{
   *   store: import("../../core/store.js").Store,
   *   bus: import("../../core/eventBus.js").EventBus,
   *   registry: import("../../core/registry.js").Registry,
   *   giftService: import("../giftService.js").GiftService,
   *   eventService: import("../eventService.js").EventService,
   *   sessionStorage: import("../../infra/storage.js").SessionStorage,
   * }} deps
   */
  constructor({ store, bus, registry, giftService, eventService, sessionStorage }) {
    this.store = store;
    this.bus = bus;
    this.registry = registry;
    this.giftService = giftService;
    this.eventService = eventService;
    this.sessionStorage = sessionStorage;
  }

  needsPrintSetup() {
    const event = this.store.get("currentEvent");
    if (!event) return false;
    return !this.sessionStorage.hasPrintSetupShown(event.id);
  }

  /**
   * 保存首次打印初始化配置
   */
  async savePrintSetup({ recorder, printOptions }) {
    const event = this.store.get("currentEvent");
    if (!event) return { ok: false, error: "当前未打开事项。" };

    try {
      const updated = {
        ...event,
        recorder: String(recorder || "").trim(),
        printOptions: {
          ...mergePrintOptions(event.printOptions),
          ...printOptions,
        },
      };
      await this.eventService.persistCurrentEvent(updated);
      this.sessionStorage.markPrintSetupShown(event.id);
      return { ok: true };
    } catch (error) {
      console.error("[ExportService] 保存打印配置失败:", error);
      return { ok: false, error: "保存打印配置失败，请重试。" };
    }
  }

  /**
   * 准备打印/导出 PDF：确保数据已解密并计算是否需要分批
   * @param {{ gifts?: Array<object>|null }} [options]
   */
  async preparePrint({ gifts: customGifts = null } = {}) {
    const event = this.store.get("currentEvent");
    if (!event) return { ok: false, error: "当前未打开事项。" };

    const hasCustom = Array.isArray(customGifts);
    if (!hasCustom) {
      await this.giftService.ensureAllDecrypted();
    }
    const gifts = hasCustom ? customGifts : this.store.get("gifts");
    const totals = hasCustom ? computeTotals(gifts) : null;
    const activeCount = hasCustom ? totals.totalGivers : gifts.filter((g) => g.data && !g.data.abolished).length;
    if (activeCount === 0) {
      return {
        ok: false,
        info: hasCustom ? "当前条件下没有有效的礼金记录，无需导出。" : "当前事项没有有效的礼金记录，无需打印。",
      };
    }

    const threshold = CONFIG.PRINT_SPLIT_THRESHOLD;
    const totalChunks = gifts.length > threshold ? Math.ceil(gifts.length / threshold) : 1;
    const chunks = [];
    for (let i = 0; i < totalChunks; i++) {
      const start = i * threshold;
      const end = Math.min(start + threshold, gifts.length);
      const chunk = { start, end, partIndex: totalChunks > 1 ? i + 1 : null, totalParts: totalChunks > 1 ? totalChunks : null };
      if (hasCustom) {
        chunk.giftsSubset = gifts.slice(start, end);
        chunk.grandTotalAmount = totals.totalAmount;
        chunk.grandTotalGivers = totals.totalGivers;
      }
      chunks.push(chunk);
    }

    return {
      ok: true,
      needsSetup: this.needsPrintSetup(),
      needsSplit: totalChunks > 1,
      chunks,
    };
  }

  getActivePrintEngineId() {
    if (isMobile()) return "pdf-lib";
    const event = this.store.get("currentEvent");
    const selected = event?.printOptions?.pdfEngine || "browser";
    return this.registry.has(selected) ? selected : "browser";
  }

  /**
   * 执行某一段的打印/PDF 导出
   * @param {{ start: number, end: number, partIndex?: number|null, totalParts?: number|null, engineId?: string, giftsSubset?: Array<object>, grandTotalAmount?: number, grandTotalGivers?: number }} params
   */
  async runPrintExport({
    start,
    end,
    partIndex = null,
    totalParts = null,
    engineId = null,
    giftsSubset = null,
    grandTotalAmount = null,
    grandTotalGivers = null,
  }) {
    if (this.store.get("isExporting")) {
      return { ok: false, busy: true, info: "正在生成 PDF，请勿重复操作..." };
    }

    const event = this.store.get("currentEvent");
    if (!event) return { ok: false, error: "当前未打开事项。" };

    const targetEngineId = engineId || this.getActivePrintEngineId();
    const exporter = this.registry.get(targetEngineId);
    if (!exporter) {
      return { ok: false, error: `未找到导出引擎: ${targetEngineId}` };
    }

    this.store.setState({ isExporting: true });
    this.bus.emit(APP_EVENTS.EXPORT_STATE_CHANGED, { exporting: true, engineId: targetEngineId });

    try {
      let subset;
      if (Array.isArray(giftsSubset)) {
        subset = giftsSubset;
      } else {
        await this.giftService.ensureRangeDecrypted(start, end);
        subset = this.store.get("gifts").slice(start, end);
      }
      const result = await exporter.export({
        event,
        giftsSubset: subset,
        partIndex,
        totalParts,
        grandTotalAmount: grandTotalAmount ?? this.store.get("totalAmountCache"),
        grandTotalGivers: grandTotalGivers ?? this.store.get("totalGiversCache"),
      });
      return result || { ok: true };
    } catch (error) {
      console.error(`[ExportService] ${targetEngineId} 导出失败:`, error);
      return { ok: false, error: "生成 PDF 时出现错误，请重试。" };
    } finally {
      this.store.setState({ isExporting: false });
      this.bus.emit(APP_EVENTS.EXPORT_STATE_CHANGED, { exporting: false, engineId: targetEngineId });
    }
  }

  /**
   * 导出 Excel（自动确保全量解密）
   */
  async exportExcel() {
    const event = this.store.get("currentEvent");
    if (!event) return { ok: false, error: "当前未打开事项。" };

    await this.giftService.ensureAllDecrypted();
    const gifts = this.store.get("gifts");
    if (gifts.length === 0) {
      return { ok: false, info: "没有可导出的数据。" };
    }

    const exporter = this.registry.get("excel");
    if (!exporter) return { ok: false, error: "未注册 Excel 导出器。" };

    try {
      await exporter.export({ event, gifts });
      return { ok: true };
    } catch (error) {
      console.error("[ExportService] Excel 导出失败:", error);
      return { ok: false, error: "导出 Excel 失败，请重试。" };
    }
  }
}

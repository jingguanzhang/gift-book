import { getTheme } from "../config/themes.js";
import { APP_EVENTS } from "../core/eventBus.js";
import { getItemsPerPage } from "../domain/event.js";
import { buildGiftSlotLayout, getRecordIndexRangeForSlotPage } from "../domain/pagination.js";
import { amountToChinese } from "../shared/money.js";
import { resolveFieldFontFamily } from "../domain/style.js";

/**
 * 主屏 -> 副屏自动同步服务（订阅 EventBus，不再由各业务方法手动调用）
 */
export class GuestSyncService {
  /**
   * @param {{ store: import("../core/store.js").Store, bus: import("../core/eventBus.js").EventBus, channel: import("../infra/guestChannel.js").GuestHostChannel, localFonts?: import("../infra/localFonts.js").LocalFontsAdapter }} deps
   */
  constructor({ store, bus, channel, localFonts = null }) {
    this.store = store;
    this.bus = bus;
    this.channel = channel;
    this.localFonts = localFonts;

    this.channel.onReady(() => this.sync());

    this.bus.on(APP_EVENTS.GIFTS_CHANGED, () => this.sync());
    this.bus.on(APP_EVENTS.GIFT_UPDATED, () => this.sync());
    this.bus.on(APP_EVENTS.PAGE_CHANGED, () => this.sync());
    this.bus.on(APP_EVENTS.EVENT_ENTERED, () => this.sync());
    this.bus.on(APP_EVENTS.EVENT_UPDATED, () => this.sync());
    this.bus.on(APP_EVENTS.EVENT_STYLE_CHANGED, () => this.sync());
  }

  open() {
    if (!this.store.get("currentEvent")) return false;
    this.channel.open();
    return true;
  }

  close() {
    this.channel.close();
  }

  sync() {
    const event = this.store.get("currentEvent");
    if (!event) return;

    const gifts = this.store.get("gifts");
    const currentPage = this.store.get("currentPage");
    const itemsPerPage = getItemsPerPage(event);
    const layout = buildGiftSlotLayout(gifts, itemsPerPage);
    const { start, end } = getRecordIndexRangeForSlotPage(layout, currentPage);

    const activeGifts = gifts
      .slice(start, end)
      .filter((g) => g.data && !g.data.abolished)
      .map((g) => ({
        id: g.id,
        name: g.data.name,
        amount: g.data.amount,
        type: g.data.type,
        amountChinese: amountToChinese(g.data.amount),
      }));

    const theme = getTheme(event.theme);
    const runtimeFonts = this.localFonts?.getFamilyMap?.();

    this.channel.sendUpdate({
      eventName: event.name,
      theme: theme.id,
      currentPage,
      itemsPerPage,
      gifts: activeGifts,
      hidePrivacy: Boolean(event.hidePrivacy),
      typeText: theme.giftLabel,
      customFonts: {
        name: resolveFieldFontFamily(event.customStyle, "name", runtimeFonts),
        type: resolveFieldFontFamily(event.customStyle, "type", runtimeFonts),
        amountChinese: resolveFieldFontFamily(event.customStyle, "amountChinese", runtimeFonts),
      },
    });
  }
}

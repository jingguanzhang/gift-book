import { getTheme } from "../../config/themes.js";
import { APP_EVENTS } from "../../core/eventBus.js";
import { getItemsPerPage } from "../../domain/event.js";
import { buildGiftSlotLayout } from "../../domain/pagination.js";
import { resolveRemarkDisplay } from "../../domain/style.js";
import { formatCurrency, fromCents, toCents } from "../../shared/money.js";
import { buildGiftBookRows } from "../../ui/giftBookGrid.js";

/**
 * 右侧礼簿展示视图（网格渲染、统计汇总、分页与跳页、单元格点击委托）
 */
export class GiftBookView {
  /**
   * @param {{
   *   contentEl: HTMLElement,
   *   pageSubtotalEl: HTMLElement,
   *   totalAmountEl: HTMLElement,
   *   totalGiversEl: HTMLElement,
   *   pageInfoEl: HTMLElement,
   *   prevBtn: HTMLButtonElement,
   *   nextBtn: HTMLButtonElement,
   *   store: import("../../core/store.js").Store,
   *   bus: import("../../core/eventBus.js").EventBus,
   *   giftService: import("../../services/giftService.js").GiftService,
   *   onSelectGift: (giftIndex: number) => void,
   *   onSpeakGift: (name: string, amount: number) => void,
   * }} deps
   */
  constructor({
    contentEl,
    pageSubtotalEl,
    totalAmountEl,
    totalGiversEl,
    pageInfoEl,
    prevBtn,
    nextBtn,
    store,
    bus,
    giftService,
    onSelectGift,
    onSpeakGift,
  }) {
    this.contentEl = contentEl;
    this.pageSubtotalEl = pageSubtotalEl;
    this.totalAmountEl = totalAmountEl;
    this.totalGiversEl = totalGiversEl;
    this.pageInfoEl = pageInfoEl;
    this.prevBtn = prevBtn;
    this.nextBtn = nextBtn;
    this.store = store;
    this.giftService = giftService;
    this.onSelectGift = onSelectGift;
    this.onSpeakGift = onSpeakGift;

    this._bindEvents();

    bus.on(APP_EVENTS.GIFTS_CHANGED, () => this.render());
    bus.on(APP_EVENTS.PAGE_CHANGED, () => this.render());
    bus.on(APP_EVENTS.EVENT_UPDATED, () => this.render());
    bus.on(APP_EVENTS.TOTALS_CHANGED, () => this.updateTotals());
    bus.on(APP_EVENTS.GIFT_UPDATED, () => this.render());
  }

  _bindEvents() {
    this.prevBtn.addEventListener("click", () => this.giftService.changePage(-1));
    this.nextBtn.addEventListener("click", () => this.giftService.changePage(1));

    this.contentEl.addEventListener("click", (e) => {
      const cell = e.target.closest("[data-gift-index]");
      if (!cell) return;
      const giftIndex = parseInt(cell.dataset.giftIndex, 10);
      if (Number.isNaN(giftIndex)) return;

      if (cell.classList.contains("name-cell") || cell.dataset.slotKind === "gift") {
        this.onSelectGift(giftIndex);
      } else if (cell.classList.contains("amount-cell")) {
        const record = this.store.get("gifts")[giftIndex];
        if (record?.data) {
          this.onSpeakGift(record.data.name, record.data.amount);
        }
      }
    });

    this.pageInfoEl.addEventListener("focusout", (e) => {
      if (e.target?.id === "current-page-input") this._handlePageInput(e.target);
    });

    this.pageInfoEl.addEventListener("keydown", (e) => {
      if (e.target?.id === "current-page-input" && e.key === "Enter") {
        e.preventDefault();
        this._handlePageInput(e.target);
        e.target.blur();
      }
    });
  }

  _handlePageInput(input) {
    const parsed = parseInt(input.value, 10);
    const ok = this.giftService.goToPage(parsed);
    if (!ok) {
      input.value = String(this.store.get("currentPage"));
    }
  }

  render() {
    const event = this.store.get("currentEvent");
    if (!event) return;
    const gifts = this.store.get("gifts");
    const pageSize = getItemsPerPage(event);
    const layout = buildGiftSlotLayout(gifts, pageSize);
    const currentPage = Math.min(Math.max(1, this.store.get("currentPage")), layout.totalPages);
    const pageSlots = layout.pages[currentPage - 1] || [];
    const theme = getTheme(event.theme);

    this.contentEl.replaceChildren(
      buildGiftBookRows({
        slots: pageSlots,
        itemsPerPage: pageSize,
        typeLabel: theme.giftLabel,
        giftItemLabel: theme.giftItemLabel,
        mode: "screen",
        remarkDisplay: resolveRemarkDisplay(event.customStyle),
      })
    );
    this.updateTotals(layout);
    this.updatePageInfo(layout);
  }

  updateTotals(precomputedLayout = null) {
    const event = this.store.get("currentEvent");
    if (!event) return;
    const pageSize = getItemsPerPage(event);
    const layout = precomputedLayout || buildGiftSlotLayout(this.store.get("gifts"), pageSize);
    const currentPage = Math.min(Math.max(1, this.store.get("currentPage")), layout.totalPages);
    const pageSlots = layout.pages[currentPage - 1] || [];

    let subtotalCents = 0;
    for (const slot of pageSlots) {
      if (slot.kind === "money" && slot.data && !slot.data.abolished) {
        subtotalCents += toCents(slot.data.amount);
      }
    }

    this.pageSubtotalEl.textContent = formatCurrency(fromCents(subtotalCents));
    this.totalAmountEl.textContent = formatCurrency(this.store.get("totalAmountCache"));
    this.totalGiversEl.textContent = String(this.store.get("totalGiversCache"));
  }

  updatePageInfo(precomputedLayout = null) {
    const event = this.store.get("currentEvent");
    if (!event) return;
    const pageSize = getItemsPerPage(event);
    const layout = precomputedLayout || buildGiftSlotLayout(this.store.get("gifts"), pageSize);
    const currentPage = Math.min(Math.max(1, this.store.get("currentPage")), layout.totalPages);
    const totalPages = layout.totalPages;
    const widthEm = Math.max(1.5, String(currentPage).length + 0.5);

    this.pageInfoEl.innerHTML = "";
    const input = document.createElement("input");
    input.type = "number";
    input.id = "current-page-input";
    input.value = String(currentPage);
    input.min = "1";
    input.max = String(totalPages);
    input.style.width = `${widthEm}em`;
    input.className = "text-center bg-transparent themed-ring rounded border p-0 mx-2 font-bold";

    this.pageInfoEl.append(document.createTextNode("第"), input, document.createTextNode(`/ ${totalPages} 页`));
    this.prevBtn.disabled = currentPage <= 1;
    this.nextBtn.disabled = currentPage >= totalPages;
  }
}

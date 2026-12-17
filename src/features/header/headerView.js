import { ASSETS } from "../../config/constants.js";
import { DEFAULT_THEME_ID, getTheme } from "../../config/themes.js";
import { APP_EVENTS } from "../../core/eventBus.js";
import { escapeHtml } from "../../shared/escape.js";

const MENU_ITEMS = [
  { action: "switch", label: "切换/创建事项" },
  { action: "backup", label: "备份/恢复数据" },
  { action: "guest-screen", label: "进入副屏" },
  { action: "edit", label: "设置此事项" },
  { action: "delete", label: "删除此事项" },
];

/**
 * 顶部事项标题下拉菜单 & 开发者支持弹窗
 */
export class HeaderView {
  /**
   * @param {{
   *   titleEl: HTMLElement,
   *   triggerEl: HTMLElement,
   *   dropdownEl: HTMLElement,
   *   supportBtn: HTMLElement|null,
   *   bus: import("../../core/eventBus.js").EventBus,
   *   modal: import("../../ui/modal.js").ModalManager,
   *   handlers: Record<string, () => void>,
   * }} deps
   */
  constructor({ titleEl, triggerEl, dropdownEl, supportBtn, bus, modal, handlers }) {
    this.titleEl = titleEl;
    this.triggerEl = triggerEl;
    this.dropdownEl = dropdownEl;
    this.supportBtn = supportBtn;
    this._supportAnchor = supportBtn && typeof document !== "undefined" ? document.createComment("support-btn-anchor") : null;
    this._supportVisible = false;
    this.modal = modal;
    this.handlers = handlers;

    this._renderMenu();
    this._bindEvents();
    this.setSupportVisible(false);

    bus.on(APP_EVENTS.EVENT_ENTERED, ({ event }) => {
      this.setTitle(event.name);
      this.applyTheme(event.theme);
    });
    bus.on(APP_EVENTS.EVENT_UPDATED, ({ event }) => {
      this.setTitle(event.name);
      this.applyTheme(event.theme);
    });
    bus.on(APP_EVENTS.EVENT_STYLE_CHANGED, ({ event }) => this.applyTheme(event?.theme));
    bus.on(APP_EVENTS.EVENT_LEFT, () => this.applyTheme(DEFAULT_THEME_ID));
  }

  setTitle(name) {
    if (this.titleEl) this.titleEl.textContent = name || "";
  }

  applyTheme(themeId) {
    const visible = getTheme(themeId).showSupportButton !== false;
    this.setSupportVisible(visible);
  }

  /**
   * 按主题控制右上角支持/赞赏按钮是否挂载到 DOM（白事时不渲染，避免出现红心/打赏入口）
   * @param {boolean} visible
   */
  setSupportVisible(visible) {
    this._supportVisible = Boolean(visible);
    if (!this.supportBtn) return;
    if (this._supportVisible) {
      this.supportBtn.hidden = false;
      this.supportBtn.classList?.remove("hidden");
      if (this._supportAnchor?.parentNode && !this.supportBtn.parentNode) {
        this._supportAnchor.replaceWith(this.supportBtn);
      }
    } else {
      this.supportBtn.hidden = true;
      this.supportBtn.classList?.add("hidden");
      if (this.supportBtn.parentNode && this._supportAnchor) {
        this.supportBtn.replaceWith(this._supportAnchor);
      }
    }
  }

  _renderMenu() {
    this.dropdownEl.innerHTML = MENU_ITEMS.map(
      (item) =>
        `<a href="#" class="block px-4 py-2 text-sm themed-text font-semibold themed-link-hover" data-action="${escapeHtml(item.action)}">${escapeHtml(item.label)}</a>`
    ).join("");
  }

  _bindEvents() {
    this.triggerEl.addEventListener("click", (e) => {
      e.stopPropagation();
      this.dropdownEl.classList.toggle("hidden");
    });

    this.dropdownEl.addEventListener("click", (e) => {
      const link = e.target.closest("[data-action]");
      if (!link) return;
      e.preventDefault();
      this.dropdownEl.classList.add("hidden");
      this.handlers[link.dataset.action]?.();
    });

    window.addEventListener("click", () => {
      this.dropdownEl.classList.add("hidden");
    });

    this.supportBtn?.addEventListener("click", () => this.openSupportModal());
  }

  openSupportModal() {
    if (!this._supportVisible) return;
    const imgBoxClass =
      "w-48 h-48 bg-gray-50 border-2 border-dashed border-gray-300 rounded-xl flex items-center justify-center overflow-hidden mb-3 relative group transition-all hover:border-solid";

    const html = `
      <div class="flex flex-col md:flex-row gap-1 justify-center items-center py-4 px-2">
        <div class="text-center flex-1 w-full flex flex-col items-center">
          <h4 class="font-bold text-lg text-gray-800 mb-1">联系作者</h4>
          <p class="text-md text-gray-500 mb-4">反馈、功能建议 · 交流</p>
          <div class="${imgBoxClass} hover:border-blue-400">
            <img src="${escapeHtml(ASSETS.qrWechatContact)}" alt="微信二维码" class="w-full h-full object-contain p-1">
            <div class="absolute inset-0 hidden items-center justify-center text-gray-400 bg-gray-50 text-sm">此处放微信二维码</div>
          </div>
          <p class="text-sm font-medium text-gray-700 bg-gray-100 px-3 py-1 rounded-full mt-1">微信交流</p>
        </div>
        <div class="w-full h-px md:w-px md:h-64 bg-gray-200"></div>
        <div class="text-center flex-1 w-full flex flex-col items-center">
          <h4 class="font-bold text-lg text-gray-800 mb-1">打赏支持</h4>
          <p class="text-md text-gray-500 mb-4">开源不易，请作者喝杯咖啡</p>
          <div class="${imgBoxClass} hover:border-red-400">
            <img src="${escapeHtml(ASSETS.qrWechatReward)}" alt="收款码" class="w-full h-full object-contain p-1">
            <div class="absolute inset-0 hidden items-center justify-center text-gray-400 bg-gray-50 text-sm">此处放收款码</div>
          </div>
          <p class="text-sm font-medium text-red-600 bg-red-50 px-3 py-1 rounded-full mt-1">感谢您的鼓励与支持 ❤️</p>
        </div>
      </div>
      <div class="text-center mt-2 p-3 bg-yellow-50 rounded-lg text-xs text-yellow-700 border border-yellow-200">
        <i class="ri-information-line align-middle mr-1"></i>
        本程序为开源免费程序，如果您觉得这个系统对您有帮助，欢迎联系作者提建议。
      </div>`;

    const { contentEl } = this.modal.open({
      title: "联系开发者",
      content: html,
      size: "sm",
      actions: [{ text: "关闭", className: "themed-button-secondary border px-6 py-2 rounded-lg" }],
    });

    contentEl.querySelectorAll("img").forEach((img) => {
      img.addEventListener("error", () => {
        img.style.display = "none";
        if (img.nextElementSibling) img.nextElementSibling.style.display = "flex";
      });
    });
  }
}

import { escapeHtml } from "../shared/escape.js";

/**
 * 统一模态框控制器（同步挂载 DOM，无需 setTimeout 绑定事件；支持点击 X 触发 onDismiss 防止 Promise 挂起）
 */
export class ModalManager {
  /**
   * @param {{ container: HTMLElement, dialog: HTMLElement, titleEl: HTMLElement, contentEl: HTMLElement, actionsEl: HTMLElement, closeBtn?: HTMLElement|null }} refs
   */
  constructor({ container, dialog, titleEl, contentEl, actionsEl, closeBtn = null }) {
    this.container = container;
    this.dialog = dialog;
    this.titleEl = titleEl;
    this.contentEl = contentEl;
    this.actionsEl = actionsEl;
    this.closeBtn = closeBtn;
    /** @type {(() => void)|null} */
    this._onDismiss = null;
    /** @type {(() => void)|null} */
    this._onCleanup = null;

    this.closeBtn?.addEventListener("click", () => this.dismiss());
  }

  isOpen() {
    return !this.container.classList.contains("hidden");
  }

  /**
   * 打开弹窗（同步渲染 DOM，返回 contentEl 与 actionsEl 方便立即绑定事件）
   * @param {{
   *   title: string,
   *   subtitle?: string,
   *   subtitleClass?: string,
   *   content: string|Node,
   *   actions?: Array<{ text: string, icon?: string, className?: string, id?: string, role?: "primary"|"secondary"|"action", disabled?: boolean, keepOpen?: boolean, handler?: () => void }>,
   *   size?: "sm"|"md"|"lg"|"full",
   *   focusSelector?: string,
   *   focusPrimary?: boolean,
   *   onDismiss?: () => void,
   *   onCleanup?: () => void,
   *   leftSlot?: Node|null,
   * }} options
   */
  open(options) {
    const {
      title,
      subtitle = "",
      subtitleClass = "text-sm text-orange-600 font-normal",
      content,
      actions = [],
      size = "sm",
      focusSelector = "",
      focusPrimary = true,
      onDismiss = null,
      onCleanup = null,
      leftSlot = null,
    } = options;

    this._runCleanup();
    this._onDismiss = onDismiss;
    this._onCleanup = onCleanup;

    this.dialog.classList.remove("modal-large", "modal-medium", "modal-full");
    if (size === "full") this.dialog.classList.add("modal-full");
    else if (size === "lg") this.dialog.classList.add("modal-large");
    else if (size === "md") this.dialog.classList.add("modal-medium");

    this.titleEl.textContent = title || "";
    if (subtitle) {
      const subEl = document.createElement("p");
      subEl.className = subtitleClass;
      subEl.textContent = subtitle;
      this.titleEl.appendChild(subEl);
    }

    if (content instanceof Node) {
      this.contentEl.replaceChildren(content);
    } else {
      this.contentEl.innerHTML = content || "";
    }

    this.actionsEl.classList.remove("hidden");
    this.actionsEl.innerHTML = "";

    if (leftSlot) {
      this.actionsEl.appendChild(leftSlot);
    }

    let primaryBtn = null;
    actions.forEach((action, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `${action.className || ""} themed-ring focus:outline-none`.trim();
      if (action.id) btn.id = action.id;
      if (action.disabled) btn.disabled = true;

      if (action.icon) {
        btn.innerHTML = `<i class="${escapeHtml(action.icon)}"></i>${escapeHtml(action.text)}`;
      } else {
        btn.textContent = action.text;
      }

      const role = action.role || (idx === actions.length - 1 ? "primary" : "secondary");
      btn.dataset.role = role;
      btn.addEventListener("click", () => {
        if (btn.disabled) return;
        const shouldClose = !action.keepOpen;
        if (shouldClose) {
          // 显式点击按钮时不再重复触发 dismiss
          this._onDismiss = null;
        }
        action.handler?.();
        if (shouldClose) this.close();
      });

      if (role === "primary") primaryBtn = btn;
      this.actionsEl.appendChild(btn);
    });

    this.container.classList.remove("hidden");
    document.body.style.overflow = "hidden";

    queueMicrotask(() => {
      if (focusSelector) {
        const target = this.contentEl.querySelector(focusSelector);
        if (target && typeof target.focus === "function") {
          target.focus();
          return;
        }
      }
      if (focusPrimary && primaryBtn && !primaryBtn.disabled) {
        primaryBtn.focus();
      }
    });

    return {
      contentEl: this.contentEl,
      actionsEl: this.actionsEl,
      close: () => this.close(),
    };
  }

  /**
   * 隐藏底部按钮栏（如进入行内编辑时）
   */
  setActionsVisible(visible) {
    this.actionsEl.classList.toggle("hidden", !visible);
  }

  /**
   * 触发当前弹窗的主操作按钮或取消按钮（供键盘快捷键调用）
   * @param {"primary"|"secondary"} role
   */
  triggerRole(role) {
    if (!this.isOpen() || this.actionsEl.classList.contains("hidden")) return false;
    const selector = `button[data-role="${role}"]`;
    const btn = this.actionsEl.querySelector(selector) || (role === "primary" ? this.actionsEl.querySelector("button:last-child") : null);
    if (btn && !btn.disabled) {
      btn.click();
      return true;
    }
    return false;
  }

  /**
   * 用户通过关闭按钮 / Esc 主动取消弹窗
   */
  dismiss() {
    const dismissHandler = this._onDismiss;
    this._onDismiss = null;
    this.close();
    dismissHandler?.();
  }

  /**
   * 关闭弹窗并重置容器状态
   */
  close() {
    this._onDismiss = null;
    this._runCleanup();
    this.container.classList.add("hidden");
    this.dialog.classList.remove("modal-large", "modal-medium", "modal-full");
    this.contentEl.innerHTML = "";
    this.actionsEl.innerHTML = "";
    this.actionsEl.classList.remove("hidden");
    document.body.style.overflow = "auto";
  }

  _runCleanup() {
    const cleanup = this._onCleanup;
    this._onCleanup = null;
    try {
      cleanup?.();
    } catch (error) {
      console.error("[ModalManager] cleanup 失败:", error);
    }
  }
}

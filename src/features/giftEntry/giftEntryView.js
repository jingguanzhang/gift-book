import { DEFAULT_PAYMENT_TYPE, getPaymentType, PAYMENT_TYPES } from "../../config/paymentTypes.js";
import { PRESET_REMARK_FIELDS } from "../../config/remarkFields.js";
import { escapeHtml } from "../../shared/escape.js";
import { bindRemarkInputConstraints, collectRemarkData, sanitizeRemarkFieldValue } from "../../ui/remarkForm.js";
import { openConfirmGiftModal } from "./confirmGiftModal.js";

/**
 * 左侧礼金录入表单视图（收款渠道与备注预设均由配置文件驱动渲染）
 */
export class GiftEntryView {
  /**
   * @param {{
   *   form: HTMLFormElement,
   *   giftService: import("../../services/giftService.js").GiftService,
   *   speechService: import("../../services/speechService.js").SpeechService,
   *   modal: import("../../ui/modal.js").ModalManager,
   *   notify: (msg: string, type?: "info"|"success"|"error") => void,
   * }} deps
   */
  constructor({ form, giftService, speechService, modal, notify }) {
    this.form = form;
    this.giftService = giftService;
    this.speechService = speechService;
    this.modal = modal;
    this.notify = notify;

    this.nameInput = form.querySelector("#guest-name");
    this.amountInput = form.querySelector("#gift-amount");
    this.paymentContainer = form.querySelector("#payment-type-options");
    this.presetContainer = form.querySelector("#remark-preset-buttons");
    this.dynamicInputsContainer = form.querySelector("#remark-inputs-container");
    this.selectedPresets = new Set();

    this._renderPaymentTypes();
    this._renderPresetButtons();
    this._bindEvents();
    bindRemarkInputConstraints(this.dynamicInputsContainer);
  }

  _renderPaymentTypes() {
    if (!this.paymentContainer) return;
    this.paymentContainer.innerHTML = PAYMENT_TYPES.map(
      (pt) => `
        <label class="flex items-center space-x-2 cursor-pointer">
          <input type="radio" name="payment-type" value="${escapeHtml(pt.value)}" class="themed-text-radio themed-ring" ${pt.default ? "checked" : ""} />
          <span>${escapeHtml(pt.label)}</span>
        </label>`
    ).join("");
  }

  _renderPresetButtons() {
    if (!this.presetContainer) return;
    this.presetContainer.innerHTML = PRESET_REMARK_FIELDS.map(
      (f) =>
        `<button type="button" class="remark-preset-btn px-3 py-1.5 text-xs border rounded-lg themed-ring" data-preset="${escapeHtml(f.key)}">${escapeHtml(f.buttonLabel || f.label)}</button>`
    ).join("");
  }

  _bindEvents() {
    this.presetContainer?.addEventListener("click", (e) => {
      const btn = e.target.closest(".remark-preset-btn");
      if (!btn) return;
      e.preventDefault();
      this._togglePreset(btn.dataset.preset, btn);
    });

    this.paymentContainer?.addEventListener("change", (e) => {
      const radio = e.target?.closest?.('input[name="payment-type"]');
      if (!radio) return;
      if (getPaymentType(radio.value)?.requiresCustomRemark) {
        this._setPresetActive("custom", true);
      }
    });

    this.form.addEventListener("submit", async (e) => {
      e.preventDefault();
      await this._handleSubmit();
    });
  }

  _setPresetActive(preset, active) {
    const btn = this.presetContainer?.querySelector(`.remark-preset-btn[data-preset="${preset}"]`);
    if (active) {
      if (this.selectedPresets.has(preset)) return;
      this.selectedPresets.add(preset);
      btn?.classList.add("themed-button-primary", "themed-button-secondary");
    } else {
      if (!this.selectedPresets.has(preset)) return;
      this.selectedPresets.delete(preset);
      btn?.classList.remove("themed-button-primary", "themed-button-secondary");
    }
    this._renderDynamicRemarkInputs();
  }

  _togglePreset(preset, btn) {
    if (this.selectedPresets.has(preset)) {
      this.selectedPresets.delete(preset);
      btn.classList.remove("themed-button-primary", "themed-button-secondary");
    } else {
      this.selectedPresets.add(preset);
      btn.classList.add("themed-button-primary", "themed-button-secondary");
    }
    this._renderDynamicRemarkInputs();
  }

  _renderDynamicRemarkInputs() {
    const preserved = {};
    this.dynamicInputsContainer.querySelectorAll("[data-remark-type]").forEach((input) => {
      preserved[input.dataset.remarkType] = input.value;
    });

    this.dynamicInputsContainer.innerHTML = "";
    for (const field of PRESET_REMARK_FIELDS) {
      if (!this.selectedPresets.has(field.key)) continue;
      const displayLabel = field.buttonLabel || field.label;
      const row = document.createElement("div");
      row.className = field.multiline ? "flex items-start" : "flex items-center";

      const label = document.createElement("label");
      label.className = field.multiline ? "text-sm font-medium text-gray-700 w-12 pt-2" : "text-sm font-medium text-gray-700 w-12";
      label.textContent = `${displayLabel}:`;

      let input;
      if (field.multiline) {
        input = document.createElement("textarea");
        input.rows = 2;
        input.className = "flex-1 p-2 border rounded themed-ring resize-y";
        if (field.key === "custom") input.id = "guest-remark-custom";
      } else {
        input = document.createElement("input");
        input.type = "text";
        input.className = "flex-1 p-2 border rounded themed-ring";
        if (field.numericOnly) {
          input.inputMode = "numeric";
          input.pattern = "[0-9]*";
          input.autocomplete = "off";
          input.dataset.numericOnly = "true";
        }
      }
      input.dataset.remarkType = field.key;
      input.placeholder = field.key === "custom" ? "备注内容（选填）" : `请输入${field.label}`;
      input.value = field.numericOnly ? sanitizeRemarkFieldValue(field.key, preserved[field.key] || "") : preserved[field.key] || "";

      row.append(label, input);
      this.dynamicInputsContainer.appendChild(row);
    }
  }

  /**
   * 重置录入表单；preservePresets 为 true 时保留已勾选的备注预设按钮并仅清空其输入值
   * @param {{ preservePresets?: boolean }} [options]
   */
  resetForm({ preservePresets = false } = {}) {
    this.form.reset();
    const defaultRadio = this.form.querySelector(`input[name="payment-type"][value="${DEFAULT_PAYMENT_TYPE}"]`);
    if (defaultRadio) defaultRadio.checked = true;

    if (preservePresets) {
      this.dynamicInputsContainer.querySelectorAll("[data-remark-type]").forEach((input) => {
        input.value = "";
      });
      return;
    }

    this.selectedPresets.clear();
    this.presetContainer?.querySelectorAll(".remark-preset-btn").forEach((btn) => {
      btn.classList.remove("themed-button-primary", "themed-button-secondary");
    });
    this._renderDynamicRemarkInputs();
  }

  canQuickSubmit() {
    return Boolean(this.nameInput.value.trim() && this.amountInput.value.trim());
  }

  triggerSubmit() {
    this.form.querySelector('button[type="submit"]')?.click();
  }

  async _handleSubmit() {
    const name = this.nameInput.value.trim();
    const amountStr = this.amountInput.value;
    const type = this.form.querySelector('input[name="payment-type"]:checked')?.value || "";
    const remarkData = collectRemarkData(this.form);

    const check = await this.giftService.prepareGiftSubmission({ name, amountStr, type, remarkData });
    if (!check.ok) {
      if (getPaymentType(type)?.requiresCustomRemark && (!remarkData.custom || !remarkData.custom.trim())) {
        this._setPresetActive("custom", true);
        this.form.querySelector('[data-remark-type="custom"]')?.focus();
      }
      this.notify(check.error, "error");
      return;
    }

    this.amountInput.blur();
    openConfirmGiftModal({
      modal: this.modal,
      name,
      amount: check.amount,
      remarkData,
      nameExists: check.nameExists,
      exactMatchExists: check.exactMatchExists,
      onConfirm: async (finalRemarkData) => {
        const res = await this.giftService.addGift({ name, amount: check.amount, type, remarkData: finalRemarkData });
        if (res.ok) {
          this.modal.close();
          this.resetForm({ preservePresets: true });
          this.nameInput.focus();
          this.speechService.speakGift(name, check.amount);
          this.notify("录入成功！", "success");
        } else if (res.cancelled) {
          this.modal.close();
        } else if (res.error) {
          this.modal.close();
          this.notify(res.error, "error");
        }
      },
    });
  }
}

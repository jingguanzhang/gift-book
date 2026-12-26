import { PAYMENT_TYPES } from "../../config/paymentTypes.js";
import {
  diffRemarkChangeLog,
  formatAmountChangeLog,
  formatNameChangeLog,
  getCorrectionQuota,
  getMaxEditableNameChars,
  validateNameCorrection,
} from "../../domain/audit.js";
import { normalizeRemarkData } from "../../domain/remark.js";
import { escapeHtml } from "../../shared/escape.js";
import { bindRemarkInputConstraints, buildRemarkInputsHtml, collectRemarkData } from "../../ui/remarkForm.js";

function disableOtherEditButtons(container) {
  ["btn-correct-name", "btn-modify-amount", "btn-edit-remarks"].forEach((id) => {
    const btn = container.querySelector(`#${id}`);
    if (!btn) return;
    btn.disabled = true;
    btn.classList.add("opacity-50", "cursor-not-allowed");
  });
}

function bindEnterToSave(areaEl, onSave) {
  areaEl.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target?.tagName !== "TEXTAREA") {
      e.preventDefault();
      e.stopPropagation();
      onSave();
    }
  });
}

/**
 * 启用姓名逐字纠错行内编辑（支持 IME 组合输入与修改字数上限锁定）
 */
export function startInlineNameEdit({ container, giftIndex, giftData, giftService, modal, notify, onDone }) {
  const quota = getCorrectionQuota(giftData);
  if (!quota.canCorrectName) {
    notify("该礼金姓名纠错次数已达上限。", "info");
    return;
  }

  let originalChars = Array.from(giftData.name || "");
  if (originalChars.length === 0) originalChars = [""];
  const maxEditable = getMaxEditableNameChars(originalChars.length, quota.nameUsed);

  disableOtherEditButtons(container);
  modal.setActionsVisible(false);

  const area = container.querySelector("#name-display-area");
  if (!area) return;

  area.innerHTML = `
    <div class="themed-edit-area text-center space-y-3">
      <label class="block font-medium">纠错姓名</label>
      <div id="inline-name-inputs" class="flex justify-center gap-2 flex-wrap mb-1">
        ${originalChars
          .map(
            (ch, idx) =>
              `<input type="text" data-index="${idx}" value="${escapeHtml(ch)}" maxlength="1" class="w-10 h-10 text-center border rounded themed-ring focus:outline-none focus:ring-2 focus:ring-blue-400 selection:bg-blue-200" autocomplete="off" inputmode="text">`
          )
          .join("")}
      </div>
      <p class="text-xs text-gray-500">本次最多可修改${maxEditable}个字，剩余纠错次数${quota.nameRemaining}次。</p>
      <div class="flex justify-center space-x-2">
        <button type="button" id="inline-cancel" class="text-sm px-3 py-1 rounded themed-button-secondary border">取消</button>
        <button type="button" id="inline-save" class="text-sm px-3 py-1 rounded themed-button-primary">保存</button>
      </div>
    </div>`;

  const inputs = Array.from(area.querySelectorAll("#inline-name-inputs input"));
  const changedIndices = new Set();

  const enforceLimit = () => {
    const reached = changedIndices.size >= maxEditable;
    inputs.forEach((input) => {
      const idx = parseInt(input.dataset.index, 10);
      const locked = reached && !changedIndices.has(idx);
      input.disabled = locked;
      input.classList.toggle("bg-gray-100", locked);
      input.classList.toggle("cursor-not-allowed", locked);
    });
  };

  inputs.forEach((input) => {
    let composing = false;
    const sync = () => {
      const idx = parseInt(input.dataset.index, 10);
      let val = input.value.trim();
      const chars = Array.from(val);
      if (chars.length > 1) val = chars[chars.length - 1];
      if (input.value !== val) input.value = val;

      if (val && val !== originalChars[idx]) changedIndices.add(idx);
      else changedIndices.delete(idx);
      enforceLimit();
    };

    input.addEventListener("compositionstart", () => {
      composing = true;
    });
    input.addEventListener("compositionend", () => {
      composing = false;
      sync();
    });
    input.addEventListener("input", () => {
      if (!composing) sync();
    });
    input.addEventListener("focus", () => input.select());
  });
  enforceLimit();

  const handleSave = async () => {
    const check = validateNameCorrection(
      originalChars,
      inputs.map((i) => i.value),
      maxEditable
    );
    if (!check.valid) {
      notify(check.error, check.level || "error");
      return;
    }
    const res = await giftService.updateGift(giftIndex, { name: check.newName }, formatNameChangeLog(giftData.name, check.newName), "correction");
    if (res.ok) notify("修改成功", "success");
    else if (res.error) notify(res.error, "error");
    onDone();
  };

  area.querySelector("#inline-cancel").addEventListener("click", onDone);
  area.querySelector("#inline-save").addEventListener("click", handleSave);
  bindEnterToSave(area, handleSave);
}

/**
 * 启用金额与收款类型行内编辑（金额限改 1 次）
 */
export function startInlineAmountEdit({ container, giftIndex, giftData, giftService, modal, notify, onDone }) {
  const quota = getCorrectionQuota(giftData);
  if (!quota.canModifyAmount) {
    notify("该礼金金额已修改过，无法再次调整。", "info");
    return;
  }

  disableOtherEditButtons(container);
  modal.setActionsVisible(false);

  const area = container.querySelector("#amount-display-area");
  if (!area) return;

  const radios = PAYMENT_TYPES.map(
    (pt) => `
      <label class="flex items-center text-sm font-normal cursor-pointer">
        <input type="radio" name="inline-edit-type" value="${escapeHtml(pt.value)}" ${giftData.type === pt.value ? "checked" : ""} class="mr-1 themed-ring">${escapeHtml(pt.label)}
      </label>`
  ).join("");

  area.innerHTML = `
    <div class="themed-edit-area">
      <label class="block font-medium mb-1">修改金额与类型</label>
      <input type="number" id="inline-edit-amount" value="${escapeHtml(giftData.amount)}" min="0" step="0.01" class="w-full p-2 border rounded themed-ring mb-2">
      <div class="flex flex-wrap gap-x-3 gap-y-1 mb-2">${radios}</div>
      <p class="text-xs text-gray-500 mb-2">提示：金额仅支持修改一次，请谨慎操作。</p>
      <div class="flex justify-end space-x-2">
        <button type="button" id="inline-cancel" class="text-sm px-3 py-1 rounded themed-button-secondary border">取消</button>
        <button type="button" id="inline-save" class="text-sm px-3 py-1 rounded themed-button-primary">保存</button>
      </div>
    </div>`;

  const handleSave = async () => {
    const newAmount = parseFloat(area.querySelector("#inline-edit-amount").value);
    const newType = area.querySelector('input[name="inline-edit-type"]:checked')?.value || giftData.type;
    if (!Number.isFinite(newAmount) || newAmount < 0) {
      notify("请输入有效金额。", "error");
      return;
    }
    if (newAmount === giftData.amount && newType === giftData.type) {
      onDone();
      return;
    }
    const log = formatAmountChangeLog(giftData.amount, newAmount, giftData.type, newType);
    const res = await giftService.updateGift(giftIndex, { amount: newAmount, type: newType }, log, "correction");
    if (res.ok) notify("修改成功", "success");
    else if (res.error) notify(res.error, "error");
    onDone();
  };

  area.querySelector("#inline-cancel").addEventListener("click", onDone);
  area.querySelector("#inline-save").addEventListener("click", handleSave);
  bindEnterToSave(area, handleSave);
  area.querySelector("#inline-edit-amount")?.focus();
}

/**
 * 打开独立备注编辑弹窗
 */
export function openEditRemarksModal({ giftIndex, giftData, giftService, modal, notify, onBack }) {
  const currentRemark = normalizeRemarkData(giftData.remarkData);
  const { contentEl } = modal.open({
    title: "修改备注",
    content: `<div class="space-y-3 text-left">${buildRemarkInputsHtml(currentRemark)}</div>`,
    size: "sm",
    // 右上角关闭应返回详情页而非连同详情/统计一并关闭（与底部「返回详情」一致）
    onDismiss: onBack,
    focusSelector: '[data-remark-type="gift"], [data-remark-type]',
    actions: [
      {
        text: "返回详情",
        className: "themed-button-secondary border px-4 py-2 rounded",
        role: "secondary",
        keepOpen: true,
        handler: onBack,
      },
      {
        text: "保存",
        className: "themed-button-primary px-4 py-2 rounded",
        role: "primary",
        keepOpen: true,
        handler: async () => {
          const nextRemark = collectRemarkData(contentEl);
          const changeLog = diffRemarkChangeLog(currentRemark, nextRemark);
          if (!changeLog) {
            onBack();
            return;
          }
          const res = await giftService.updateGift(giftIndex, { remarkData: nextRemark }, changeLog, "remark");
          if (res.ok) notify("修改成功", "success");
          else if (res.error) notify(res.error, "error");
          onBack();
        },
      },
    ],
  });

  bindRemarkInputConstraints(contentEl);
}

/**
 * 弹出作废理由输入框并执行软删除
 */
export function openAbolishGiftFlow({ giftIndex, giftData, giftService, modal, notify }) {
  if (giftData.abolished) {
    notify("该记录已被作废。");
    return;
  }

  const content = `
    <div class="space-y-3 text-left">
      <p class="text-sm text-red-600">请输入作废理由（必填）：</p>
      <textarea id="abolish-reason-input" class="w-full p-3 border rounded themed-ring" rows="4"
        placeholder="例如：重复录入、错误记录、客人撤销礼金等" required></textarea>
      <p class="text-xs text-gray-500">注：作废后，该记录将保留在系统中但不计入总金额，并且不会在打印PDF时显示。</p>
    </div>`;

  const { contentEl } = modal.open({
    title: "请输入作废理由",
    content,
    size: "sm",
    focusSelector: "#abolish-reason-input",
    actions: [
      { text: "取消", className: "themed-button-secondary border px-4 py-2 rounded", role: "secondary" },
      {
        text: "下一步",
        className: "themed-button-primary text-white px-4 py-2 rounded",
        role: "primary",
        keepOpen: true,
        handler: async () => {
          const reason = contentEl.querySelector("#abolish-reason-input")?.value.trim() || "";
          if (!reason) {
            notify("请填写作废理由。", "error");
            return;
          }
          const res = await giftService.abolishGift(giftIndex, reason);
          if (res.ok) {
            modal.close();
            notify("记录已作废。", "success");
          } else if (res.error) {
            notify(res.error, "error");
          } else if (res.info) {
            notify(res.info, "info");
          }
        },
      },
    ],
  });
}

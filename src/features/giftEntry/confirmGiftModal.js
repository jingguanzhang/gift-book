import { formatRemarkText } from "../../domain/remark.js";
import { escapeHtml } from "../../shared/escape.js";
import { amountToChinese, formatCurrency } from "../../shared/money.js";
import { bindRemarkInputConstraints, buildRemarkInputsHtml, collectRemarkData } from "../../ui/remarkForm.js";

/**
 * 礼金录入确认弹窗（区分普通 / 同名 / 同名同金额）
 * @param {{
 *   modal: import("../../ui/modal.js").ModalManager,
 *   name: string,
 *   amount: number,
 *   remarkData: Record<string, string>,
 *   nameExists: boolean,
 *   exactMatchExists: boolean,
 *   onConfirm: (finalRemarkData: Record<string, string>) => Promise<void>,
 * }} options
 */
export function openConfirmGiftModal({ modal, name, amount, remarkData, nameExists, exactMatchExists, onConfirm }) {
  const safeName = escapeHtml(name);
  const safeAmount = escapeHtml(formatCurrency(amount));
  const safeChinese = escapeHtml(amountToChinese(amount));
  const isDuplicate = nameExists || exactMatchExists;

  let title;
  let content;

  if (exactMatchExists) {
    title = "重复信息确认";
    content = `
      <div class="space-y-3 text-left">
        <div class="p-3 bg-red-100 border-red-500 text-red-800 rounded-md">
          <strong class="font-bold">警告：</strong>
          <p class="text-sm">系统中已存在“相同姓名”且“相同金额”的记录，为避免重复录入，请仔细核对。</p>
        </div>
        <p><strong>来宾姓名:</strong> <span class="text-lg">${safeName}</span></p>
        <p><strong>金额:</strong> <span class="font-bold text-xl themed-text">${safeAmount}</span></p>
        <label class="block text-sm font-medium text-gray-700">如非重复，建议填写备注(选填)</label>
        <div class="space-y-2">${buildRemarkInputsHtml(remarkData)}</div>
      </div>`;
  } else if (nameExists) {
    title = "同名信息确认";
    content = `
      <div class="space-y-3 text-left">
        <div class="p-2 bg-yellow-100 text-yellow-800 rounded-md text-sm">
          <strong>注意：</strong>系统中已存在名为 <strong>${safeName}</strong> 的记录。为避免混淆，建议您添加备注。
        </div>
        <p><strong>来宾姓名:</strong> <span class="text-lg">${safeName}</span></p>
        <p><strong>金额:</strong> <span class="font-bold text-xl themed-text">${safeAmount}</span></p>
        <label class="block text-sm font-medium text-gray-700">如非重复，建议填写备注(选填)</label>
        <div class="space-y-2">${buildRemarkInputsHtml(remarkData)}</div>
      </div>`;
  } else {
    const remarkDisplay = formatRemarkText(remarkData);
    title = "请确认录入信息";
    content = `
      <div class="space-y-3 text-left">
        <p><strong>来宾姓名:</strong> <span class="text-lg">${safeName}</span></p>
        <p><strong>数字金额:</strong> <span class="font-bold text-xl themed-text">${safeAmount}</span></p>
        <p><strong>大写金额:</strong> <span class="font-bold text-xl themed-text">${safeChinese}</span></p>
        ${remarkDisplay ? `<p><strong>备注:</strong> ${escapeHtml(remarkDisplay)}</p>` : ""}
      </div>`;
  }

  const { contentEl } = modal.open({
    title,
    content,
    size: "sm",
    actions: [
      { text: "返回修改", className: "themed-button-secondary border px-4 py-2 rounded", role: "secondary" },
      {
        text: "确认提交",
        className: "themed-button-primary px-4 py-2 rounded",
        role: "primary",
        keepOpen: true,
        handler: async () => {
          const finalRemark = isDuplicate ? collectRemarkData(contentEl) : remarkData;
          await onConfirm(finalRemark);
        },
      },
    ],
  });

  if (isDuplicate) {
    bindRemarkInputConstraints(contentEl);
  }
}

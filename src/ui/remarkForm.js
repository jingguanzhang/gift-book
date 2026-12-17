import { REMARK_FIELDS } from "../config/remarkFields.js";
import { normalizeRemarkData } from "../domain/remark.js";
import { escapeHtml } from "../shared/escape.js";

/**
 * 生成完整结构化备注输入表单 HTML（用于重名确认弹窗与详情备注编辑弹窗）
 * @param {Record<string, string>|string|null|undefined} remarkData
 * @returns {string}
 */
export function buildRemarkInputsHtml(remarkData = {}) {
  const normalized = normalizeRemarkData(remarkData);
  return REMARK_FIELDS.map(({ key, label, multiline }) => {
    const value = escapeHtml(normalized[key] || "");
    const placeholder = escapeHtml(`请输入${label}(选填)`);
    const safeLabel = escapeHtml(label);
    const safeKey = escapeHtml(key);

    if (multiline) {
      return `
        <div class="mt-2">
          <label class="font-medium text-gray-700 block mb-1">${safeLabel}：</label>
          <textarea data-remark-type="${safeKey}" class="w-full p-2 border rounded themed-ring" rows="2" placeholder="${placeholder}">${value}</textarea>
        </div>`;
    }
    return `
      <div class="flex items-center">
        <label class="font-medium text-gray-700 w-12">${safeLabel}：</label>
        <input type="text" data-remark-type="${safeKey}" class="flex-1 p-2 border rounded themed-ring" placeholder="${placeholder}" value="${value}">
      </div>`;
  }).join("\n");
}

/**
 * 从指定 DOM 容器中收集结构化备注数据
 * @param {ParentNode|null|undefined} scope
 * @returns {Record<string, string>}
 */
export function collectRemarkData(scope) {
  if (!scope) return {};
  /** @type {Record<string, string>} */
  const result = {};
  scope.querySelectorAll("[data-remark-type]").forEach((input) => {
    const key = input.dataset.remarkType;
    const value = input.value.trim();
    if (key && value) {
      result[key] = value;
    }
  });
  return result;
}

/**
 * 构建详情页结构化备注展示 HTML（已转义）
 * @param {Record<string, string>|string|null|undefined} remarkData
 * @returns {string}
 */
export function buildRemarkDetailsHtml(remarkData) {
  const normalized = normalizeRemarkData(remarkData);
  if (Object.keys(normalized).length === 0) {
    return '<p class="text-gray-500">（无备注）</p>';
  }

  let html = "";
  const gridItems = [];

  for (const { key, label, multiline } of REMARK_FIELDS) {
    if (!normalized[key]) continue;
    if (key === "custom") {
      html += `<div class="mb-2 whitespace-pre-wrap">${escapeHtml(normalized[key])}</div>`;
    } else {
      const valueHtml = multiline
        ? `<span class="whitespace-pre-wrap">${escapeHtml(normalized[key])}</span>`
        : escapeHtml(normalized[key]);
      gridItems.push(`<div><span class="text-sm font-bold">${escapeHtml(label)}：</span>${valueHtml}</div>`);
    }
  }

  if (gridItems.length > 0) {
    html += `<div class="grid grid-cols-2 gap-2">${gridItems.join("")}</div>`;
  }

  return html || '<p class="text-gray-500">（无备注）</p>';
}

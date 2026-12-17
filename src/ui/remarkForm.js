import { REMARK_FIELDS } from "../config/remarkFields.js";
import { normalizeRemarkData } from "../domain/remark.js";
import { escapeHtml } from "../shared/escape.js";

const NUMERIC_REMARK_KEYS = new Set(REMARK_FIELDS.filter((f) => f.numericOnly).map((f) => f.key));
const boundScopes = new WeakSet();

/**
 * 按字段约束清洗备注输入值（如电话字段仅保留数字）
 * @param {string} key
 * @param {string} value
 * @returns {string}
 */
export function sanitizeRemarkFieldValue(key, value) {
  const str = String(value ?? "");
  if (NUMERIC_REMARK_KEYS.has(key)) {
    return str.replace(/\D+/g, "");
  }
  return str.trim();
}

/**
 * 为容器内的纯数字备注输入框绑定实时过滤（支持键盘、粘贴与中文输入法组合）
 * @param {EventTarget|null|undefined} scope
 */
export function bindRemarkInputConstraints(scope) {
  if (!scope || typeof scope.addEventListener !== "function" || boundScopes.has(scope)) return;
  boundScopes.add(scope);

  const enforceDigits = (input) => {
    if (!input || input.dataset?.numericOnly !== "true") return;
    const raw = input.value;
    const cleaned = raw.replace(/\D+/g, "");
    if (cleaned === raw) return;
    const pos = typeof input.selectionStart === "number" ? input.selectionStart : raw.length;
    const digitsBefore = raw.slice(0, pos).replace(/\D+/g, "").length;
    input.value = cleaned;
    if (typeof input.setSelectionRange === "function") {
      try {
        input.setSelectionRange(digitsBefore, digitsBefore);
      } catch {
        // 忽略不支持 selectionRange 的输入控件
      }
    }
  };

  scope.addEventListener("input", (e) => {
    if (e.isComposing) return;
    enforceDigits(e.target);
  });
  scope.addEventListener("compositionend", (e) => {
    enforceDigits(e.target);
  });
}

/**
 * 生成完整结构化备注输入表单 HTML（用于重名确认弹窗与详情备注编辑弹窗）
 * @param {Record<string, string>|string|null|undefined} remarkData
 * @returns {string}
 */
export function buildRemarkInputsHtml(remarkData = {}) {
  const normalized = normalizeRemarkData(remarkData);
  return REMARK_FIELDS.map(({ key, label, multiline, numericOnly }) => {
    const rawVal = numericOnly ? sanitizeRemarkFieldValue(key, normalized[key] || "") : normalized[key] || "";
    const value = escapeHtml(rawVal);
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
    const numericAttrs = numericOnly ? ' inputmode="numeric" pattern="[0-9]*" autocomplete="off" data-numeric-only="true"' : "";
    return `
      <div class="flex items-center">
        <label class="font-medium text-gray-700 w-12">${safeLabel}：</label>
        <input type="text" data-remark-type="${safeKey}"${numericAttrs} class="flex-1 p-2 border rounded themed-ring" placeholder="${placeholder}" value="${value}">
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
    const value = key ? sanitizeRemarkFieldValue(key, input.value) : "";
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

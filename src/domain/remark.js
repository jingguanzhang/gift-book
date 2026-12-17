import { REMARK_FIELDS } from "../config/remarkFields.js";

/**
 * 规范化备注数据（兼容旧版纯字符串备注）
 * @param {Record<string, string>|string|null|undefined} remarkData
 * @returns {Record<string, string>}
 */
export function normalizeRemarkData(remarkData) {
  if (!remarkData) return {};
  if (typeof remarkData === "string") {
    const trimmed = remarkData.trim();
    return trimmed ? { custom: trimmed } : {};
  }
  if (typeof remarkData === "object") {
    const result = {};
    for (const [key, val] of Object.entries(remarkData)) {
      if (typeof val === "string") {
        const trimmed = val.trim();
        if (trimmed) result[key] = trimmed;
      }
    }
    return result;
  }
  return {};
}

/**
 * 检查礼金记录是否包含任意非空备注
 * @param {object|null|undefined} giftData
 * @returns {boolean}
 */
export function hasRemarkData(giftData) {
  return Object.keys(normalizeRemarkData(giftData?.remarkData)).length > 0;
}

/**
 * 将备注对象格式化为纯文本
 * @param {Record<string, string>|string|null|undefined} remarkData
 * @param {string} [separator="; "]
 * @returns {string}
 */
export function formatRemarkText(remarkData, separator = "; ") {
  const normalized = normalizeRemarkData(remarkData);
  const parts = [];
  for (const { key, label } of REMARK_FIELDS) {
    if (normalized[key]) {
      parts.push(key === "custom" ? normalized[key] : `${label}：${normalized[key]}`);
    }
  }
  return parts.join(separator);
}

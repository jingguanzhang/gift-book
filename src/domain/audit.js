import { CONFIG } from "../config/constants.js";
import { REMARK_FIELDS } from "../config/remarkFields.js";

/**
 * 统计姓名纠错次数（兼容旧历史记录中缺少 changedFields 的情况）
 * @param {Array<object>} [history]
 * @returns {number}
 */
export function countNameCorrections(history) {
  if (!Array.isArray(history)) return 0;
  return history.reduce((total, entry) => {
    if (!entry || entry.type !== "correction") return total;
    if (Array.isArray(entry.changedFields) && entry.changedFields.includes("name")) return total + 1;
    if (typeof entry.changeLog === "string" && (entry.changeLog.includes("纠错姓名") || entry.changeLog.includes("将姓名由"))) {
      return total + 1;
    }
    return total;
  }, 0);
}

/**
 * 统计金额修改次数（兼容旧历史记录中缺少 changedFields 的情况）
 * @param {Array<object>} [history]
 * @returns {number}
 */
export function countAmountCorrections(history) {
  if (!Array.isArray(history)) return 0;
  return history.reduce((total, entry) => {
    if (!entry || entry.type !== "correction") return total;
    if (Array.isArray(entry.changedFields) && entry.changedFields.includes("amount")) return total + 1;
    if (typeof entry.changeLog === "string" && (/金额/.test(entry.changeLog) || entry.changeLog.toLowerCase().includes("amount"))) {
      return total + 1;
    }
    return total;
  }, 0);
}

/**
 * 计算姓名/金额剩余可纠错次数
 * @param {object} giftData
 */
export function getCorrectionQuota(giftData) {
  const isAbolished = giftData?.abolished === true;
  const nameUsed = countNameCorrections(giftData?.history);
  const amountUsed = countAmountCorrections(giftData?.history);
  const nameRemaining = Math.max(0, CONFIG.MAX_NAME_CORRECTIONS - nameUsed);
  const amountRemaining = Math.max(0, CONFIG.MAX_AMOUNT_CORRECTIONS - amountUsed);

  return {
    nameUsed,
    nameRemaining,
    canCorrectName: !isAbolished && nameRemaining > 0,
    amountUsed,
    amountRemaining,
    canModifyAmount: !isAbolished && amountRemaining > 0,
  };
}

/**
 * 计算本次姓名纠错最多允许修改的字符数：
 * - 首次：<=2 字限改 1 字，3 字限改 2 字，>=4 字限改 3 字
 * - 第二次：无论长度仅限改 1 字
 * @param {number} nameLength
 * @param {number} priorCorrectionCount
 */
export function getMaxEditableNameChars(nameLength, priorCorrectionCount) {
  if (priorCorrectionCount >= 1) return 1;
  const computed = nameLength <= 2 ? 1 : nameLength === 3 ? 2 : 3;
  return Math.max(1, Math.min(computed, nameLength));
}

/**
 * 校验逐字纠错结果
 * @param {string[]} originalChars
 * @param {string[]} updatedChars
 * @param {number} maxEditable
 * @returns {{ valid: boolean, error?: string, level?: "error"|"info", newName?: string }}
 */
export function validateNameCorrection(originalChars, updatedChars, maxEditable) {
  if (updatedChars.length !== originalChars.length) {
    return { valid: false, error: "姓名长度异常，请重试。", level: "error" };
  }
  const trimmed = updatedChars.map((c) => String(c || "").trim());
  if (trimmed.some((c) => c.length === 0)) {
    return { valid: false, error: "姓名的每个字都不能为空。", level: "error" };
  }
  const changedCount = trimmed.reduce((acc, ch, i) => (ch !== originalChars[i] ? acc + 1 : acc), 0);
  if (changedCount === 0) {
    return { valid: false, error: "姓名未发生变化。", level: "info" };
  }
  if (changedCount > maxEditable) {
    return { valid: false, error: `本次最多可修改${maxEditable}个字。`, level: "error" };
  }
  return { valid: true, newName: trimmed.join("") };
}

/**
 * 生成备注变更描述日志
 * @param {Record<string, string>} oldRemark
 * @param {Record<string, string>} newRemark
 * @returns {string}
 */
export function diffRemarkChangeLog(oldRemark, newRemark) {
  const changes = [];
  for (const { key, label } of REMARK_FIELDS) {
    const oldVal = oldRemark?.[key] || "";
    const newVal = newRemark?.[key] || "";
    if (oldVal !== newVal) {
      const from = oldVal ? `"${oldVal}"` : "（空）";
      const to = newVal ? `"${newVal}"` : "（空）";
      changes.push(`${label}从 ${from} 修改为 ${to}`);
    }
  }
  return changes.join("；");
}

/**
 * 生成姓名/金额变更日志
 */
export function formatNameChangeLog(oldName, newName) {
  return `将姓名由 "${oldName}" 更正为 "${newName}"`;
}

export function formatAmountChangeLog(oldAmount, newAmount, oldType, newType) {
  const logs = [];
  if (newAmount !== oldAmount) logs.push(`将金额由 ${oldAmount} 修改为 ${newAmount}`);
  if (newType !== oldType) logs.push(`将类型由 ${oldType} 修改为 ${newType}`);
  return logs.join("，");
}

/**
 * 判断是否存在任意纠错记录
 * @param {object} giftData
 */
export function isGiftModified(giftData) {
  return Array.isArray(giftData?.history) && giftData.history.some((h) => h?.type === "correction");
}

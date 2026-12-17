import { CONFIG } from "../config/constants.js";
import { getPaymentType } from "../config/paymentTypes.js";
import { fromCents, toCents } from "../shared/money.js";

/**
 * 礼金记录排序比较器：
 * 1. guestLevelWeight 降序（等级高的在前）
 * 2. levelUpdateTime 降序（修改过等级的在前，0 排在后）
 * 3. id 升序（录入顺序）
 */
export function compareGiftsByLevel(a, b) {
  const weightDiff = (b.guestLevelWeight || 0) - (a.guestLevelWeight || 0);
  if (weightDiff !== 0) return weightDiff;

  const timeDiff = (b.levelUpdateTime || 0) - (a.levelUpdateTime || 0);
  if (timeDiff !== 0) return timeDiff;

  return (a.id || 0) - (b.id || 0);
}

/**
 * 获取宾客等级名称
 * @param {number} [level=0]
 */
export function getGuestLevelName(level = 0) {
  return CONFIG.GUEST_LEVELS[level] ?? CONFIG.GUEST_LEVELS[0];
}

/**
 * 返回按优先级从高到低排列的宾客等级选项
 */
export function getGuestLevelOptions() {
  return CONFIG.GUEST_LEVELS.map((label, index) => ({ label, value: index })).reverse();
}

/**
 * 获取礼金记录的有效宾客等级（0 = 普宾，1..100 = 排序100..排序1）
 * @param {object} record
 */
export function getEffectiveGuestLevel(record) {
  if (record?.data?.guestLevel !== undefined && record.data.guestLevel !== null) {
    return record.data.guestLevel;
  }
  return record?.guestLevelWeight ?? 0;
}

/**
 * 将宾客等级转换为展示用排序号（100 -> 1 对应“排序1”，1 -> 100 对应“排序100”，0/普宾 -> null）
 * @param {number} level
 * @returns {number|null}
 */
export function guestLevelToRank(level) {
  const maxRank = CONFIG.GUEST_LEVELS.length - 1;
  if (!Number.isInteger(level) || level < 1 || level > maxRank) return null;
  return maxRank + 1 - level;
}

/**
 * 将用户输入的排序号解析为宾客等级（留空 -> 0 普宾，1..100 -> 100..1）
 * @param {string|number|null|undefined} input
 * @returns {{ valid: boolean, level: number }}
 */
export function rankToGuestLevel(input) {
  const raw = input === null || input === undefined ? "" : String(input).trim();
  if (raw === "") return { valid: true, level: 0 };
  if (!/^\d+$/.test(raw)) return { valid: false, level: 0 };
  const maxRank = CONFIG.GUEST_LEVELS.length - 1;
  const rank = Number.parseInt(raw, 10);
  if (!Number.isInteger(rank) || rank < 1 || rank > maxRank) return { valid: false, level: 0 };
  return { valid: true, level: maxRank + 1 - rank };
}

/**
 * 构造写回 IndexedDB 的礼金记录，确保不含明文 data
 * @param {object} giftRecord
 * @param {object} [overrides]
 */
export function buildGiftRecordForPersistence(giftRecord, overrides = {}) {
  return {
    id: giftRecord.id,
    eventId: giftRecord.eventId,
    guestLevelWeight: giftRecord.guestLevelWeight ?? 0,
    levelUpdateTime: giftRecord.levelUpdateTime ?? 0,
    encryptedData: giftRecord.encryptedData,
    ...overrides,
  };
}

/**
 * 容错补齐从 IndexedDB 读取的原始礼金记录
 * @param {object} raw
 */
export function wrapEncryptedGift(raw) {
  return {
    ...raw,
    guestLevelWeight: raw.guestLevelWeight ?? 0,
    levelUpdateTime: raw.levelUpdateTime ?? 0,
    data: null,
    _needsDecrypt: true,
  };
}

/**
 * 构造变更前数据快照
 * @param {object} data
 */
export function createGiftSnapshot(data) {
  return {
    name: data.name,
    amount: data.amount,
    type: data.type,
    remarkData: data.remarkData ? (typeof data.remarkData === "object" ? { ...data.remarkData } : data.remarkData) : data.remarkData,
    guestLevel: data.guestLevel !== undefined ? data.guestLevel : 0,
    timestamp: data.timestamp,
  };
}

/**
 * 校验礼金录入数据
 * @param {{ name: string, amountStr: string, type: string, remarkData: Record<string, string> }} input
 * @returns {{ valid: boolean, error?: string, amount?: number }}
 */
export function validateGiftInput({ name, amountStr, type, remarkData }) {
  if (!name || amountStr === "" || amountStr === null || amountStr === undefined || !type) {
    return { valid: false, error: "信息不完整，请填写姓名、金额并选择收款类型。" };
  }

  const amount = parseFloat(amountStr);
  if (!Number.isFinite(amount) || amount < 0) {
    return { valid: false, error: "金额无效，请输入非负金额。" };
  }
  if (amount > CONFIG.MAX_GIFT_AMOUNT) {
    return { valid: false, error: "金额超出允许范围。" };
  }

  const paymentConfig = getPaymentType(type);
  if (paymentConfig?.requiresCustomRemark && (!remarkData?.custom || !remarkData.custom.trim())) {
    return { valid: false, error: `当收款类型为“${paymentConfig.label}”时，请勾选并填写备注中的“其他”说明具体情况。` };
  }

  return { valid: true, amount };
}

/**
 * 检查同名与同名同金额记录
 * @param {Array<{ data: object|null }>} gifts
 * @param {string} name
 * @param {number} amount
 */
export function detectDuplicateGift(gifts, name, amount) {
  const sameName = gifts.filter((g) => g.data?.name === name);
  const amountCents = toCents(amount);
  const exactMatchExists = sameName.some((g) => toCents(g.data?.amount) === amountCents);
  return {
    nameExists: sameName.length > 0,
    exactMatchExists,
  };
}

/**
 * 计算有效记录总金额与总人数（按整数分累加）
 * @param {Array<{ data: object|null }>} gifts
 */
export function computeTotals(gifts) {
  let cents = 0;
  let count = 0;
  for (const gift of gifts) {
    if (gift.data && !gift.data.abolished) {
      cents += toCents(gift.data.amount);
      count += 1;
    }
  }
  return { totalAmount: fromCents(cents), totalGivers: count };
}

/**
 * 按姓名关键字搜索（需先保证已解密）
 * @param {Array<{ data: object|null }>} gifts
 * @param {string} keyword
 */
export function searchGiftsByName(gifts, keyword) {
  const term = String(keyword || "").trim();
  if (!term) return [];
  const results = [];
  for (let i = 0; i < gifts.length; i++) {
    if (gifts[i].data?.name?.includes(term)) {
      results.push({ gift: gifts[i], originalIndex: i });
    }
  }
  return results;
}

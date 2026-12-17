import { PAYMENT_TYPES } from "../config/paymentTypes.js";
import { Registry } from "../core/registry.js";
import { formatZhDateTime } from "../shared/date.js";
import { fromCents, toCents } from "../shared/money.js";
import { compareGiftsByLevel, getEffectiveGuestLevel, guestLevelToRank } from "./gift.js";
import { formatRemarkText, hasRemarkData, normalizeRemarkData } from "./remark.js";

/**
 * 计算礼金统计汇总（按整数分累加，防止浮点误差）
 * @param {Array<{ data: object|null }>} gifts
 */
export function computeStatistics(gifts) {
  let totalCents = 0;
  let totalGivers = 0;
  let abolishedCount = 0;
  let abolishedCents = 0;

  /** @type {Record<string, { count: number, cents: number }>} */
  const buckets = {};
  for (const pt of PAYMENT_TYPES) {
    buckets[pt.value] = { count: 0, cents: 0 };
  }

  for (const gift of gifts) {
    const data = gift?.data;
    if (!data) continue;
    const cents = toCents(data.amount);
    if (data.abolished) {
      abolishedCount += 1;
      abolishedCents += cents;
    } else {
      totalGivers += 1;
      totalCents += cents;
      const type = data.type || "其他";
      if (!buckets[type]) buckets[type] = { count: 0, cents: 0 };
      buckets[type].count += 1;
      buckets[type].cents += cents;
    }
  }

  /** @type {Record<string, number>} */
  const byType = {};
  /** @type {Record<string, { count: number, amount: number }>} */
  const byTypeDetail = {};
  for (const [type, bucket] of Object.entries(buckets)) {
    const amount = fromCents(bucket.cents);
    byType[type] = amount;
    byTypeDetail[type] = { count: bucket.count, amount };
  }

  return {
    totalAmount: fromCents(totalCents),
    totalGivers,
    byType,
    byTypeDetail,
    abolishedCount,
    abolishedAmount: fromCents(abolishedCents),
  };
}

/**
 * 创建统计筛选策略注册表
 */
export function createStatsFilterRegistry() {
  const registry = new Registry("statsFilters");

  registry.register("all", {
    id: "all",
    label: "全部记录",
    group: null,
    apply: (gifts) => [...gifts],
  });
  registry.register("max-amount", {
    id: "max-amount",
    label: "礼金最多",
    group: null,
    apply: (gifts) => [...gifts].sort((a, b) => (b.data?.amount || 0) - (a.data?.amount || 0)),
  });
  registry.register("min-amount", {
    id: "min-amount",
    label: "礼金最少",
    group: null,
    apply: (gifts) => [...gifts].sort((a, b) => (a.data?.amount || 0) - (b.data?.amount || 0)),
  });
  registry.register("has-remarks", {
    id: "has-remarks",
    label: "有备注",
    group: null,
    apply: (gifts) => gifts.filter((g) => hasRemarkData(g.data)),
  });
  registry.register("has-gifts", {
    id: "has-gifts",
    label: "有礼品",
    group: null,
    apply: (gifts) => gifts.filter((g) => Boolean(normalizeRemarkData(g.data?.remarkData).gift)),
  });
  registry.register("abolished", {
    id: "abolished",
    label: "已作废",
    group: null,
    apply: (gifts) => gifts.filter((g) => g.data?.abolished === true),
  });

  for (const pt of PAYMENT_TYPES) {
    registry.register(`type:${pt.id}`, {
      id: `type:${pt.id}`,
      label: `筛选「${pt.label}」`,
      group: "按收款方式筛选",
      apply: (gifts) => gifts.filter((g) => g.data?.type === pt.value),
    });
  }

  return registry;
}

/** 统计弹窗排序方式 */
export const STATS_SORT_OPTIONS = Object.freeze([
  { id: "default", label: "按先后顺序" },
  { id: "amount-desc", label: "礼金金额（多的在前）" },
  { id: "surname", label: "按姓氏" },
]);

const PINYIN_COLLATOR = (() => {
  try {
    return new Intl.Collator("zh-Hans-CN-u-co-pinyin");
  } catch {
    return null;
  }
})();

function compareZhChar(a, b) {
  if (PINYIN_COLLATOR) return PINYIN_COLLATOR.compare(a, b);
  return a.localeCompare(b, "zh-CN");
}

/**
 * 解析逗号分隔的优先姓氏列表（兼容中英文逗号与顿号，去重并保留输入顺序）
 * @param {string} input
 * @returns {string[]}
 */
export function parseSurnameList(input) {
  const seen = new Set();
  const list = [];
  for (const part of String(input || "").split(/[,，、]+/)) {
    const trimmed = part.trim();
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed);
      list.push(trimmed);
    }
  }
  return list;
}

function matchSurnameIndex(name, surnameList) {
  const trimmed = String(name || "").trim();
  if (!trimmed || surnameList.length === 0) return Number.POSITIVE_INFINITY;
  let bestIdx = Number.POSITIVE_INFINITY;
  let bestLen = 0;
  for (let i = 0; i < surnameList.length; i++) {
    const surname = surnameList[i];
    if (trimmed.startsWith(surname) && surname.length > bestLen) {
      bestLen = surname.length;
      bestIdx = i;
    }
  }
  return bestIdx;
}

/**
 * 按统计弹窗排序规则对记录排序：
 * 1. 已设置排序号（guestLevel > 0，对应 guest-level-select 的排序1~排序100）始终优先按排序号靠前
 * 2. 同等级（含留空的普宾）按所选排序规则排列：按先后顺序 / 礼金金额（多的在前）/ 按姓氏（支持指定优先姓氏列表，未命中者按拼音姓氏附后）
 * @param {Array<object>} gifts
 * @param {{ sortBy?: string, surnames?: string|string[] }} [options]
 */
export function sortGiftsForStats(gifts, { sortBy = "default", surnames = "" } = {}) {
  const list = [...gifts];
  if (sortBy === "default") {
    return list.sort(compareGiftsByLevel);
  }

  const surnameList = Array.isArray(surnames) ? surnames : parseSurnameList(surnames);

  return list.sort((a, b) => {
    const levelDiff = getEffectiveGuestLevel(b) - getEffectiveGuestLevel(a);
    if (levelDiff !== 0) return levelDiff;

    if (sortBy === "amount-desc") {
      const amountDiff = toCents(b.data?.amount) - toCents(a.data?.amount);
      if (amountDiff !== 0) return amountDiff;
      return compareGiftsByLevel(a, b);
    }

    if (sortBy === "surname") {
      const nameA = String(a.data?.name || "").trim();
      const nameB = String(b.data?.name || "").trim();
      const idxA = matchSurnameIndex(nameA, surnameList);
      const idxB = matchSurnameIndex(nameB, surnameList);
      if (idxA !== idxB) return idxA - idxB;
      if (idxA === Number.POSITIVE_INFINITY) {
        const firstA = Array.from(nameA)[0] || "";
        const firstB = Array.from(nameB)[0] || "";
        const cmp = compareZhChar(firstA, firstB);
        if (cmp !== 0) return cmp;
      }
      return compareGiftsByLevel(a, b);
    }

    return compareGiftsByLevel(a, b);
  });
}

const ORDERING_FILTER_IDS = new Set(["max-amount", "min-amount"]);

/**
 * 组合执行统计弹窗的筛选、关键词搜索与排序规则（供表格渲染与按当前规则导出 PDF 共用）
 * @param {Array<object>} gifts
 * @param {{ filterId?: string, sortBy?: string, surnames?: string, keyword?: string }} state
 * @param {ReturnType<typeof createStatsFilterRegistry>} registry
 */
export function filterAndSortStatsGifts(gifts, state, registry) {
  const { filterId = "all", sortBy = "default", surnames = "", keyword = "" } = state || {};
  const filter = registry.get(filterId) || registry.get("all");
  let result = filter.apply(gifts);

  const term = String(keyword || "").trim().toLowerCase();
  if (term) {
    result = result.filter((g) => {
      const data = g.data;
      if (!data) return false;
      const rank = guestLevelToRank(getEffectiveGuestLevel(g));
      const rankText = rank !== null ? `排序${rank} ${rank}` : "普宾";
      const remarkText = formatRemarkText(data.remarkData, " / ") || "无";
      const statusText = data.abolished ? "已作废" : "正常";
      const timeText = data.timestamp ? formatZhDateTime(data.timestamp) : "";
      const haystack = `${rankText} ${data.name ?? ""} ${data.amount ?? ""} ${remarkText} ${data.type ?? ""} ${timeText} ${statusText}`.toLowerCase();
      return haystack.includes(term);
    });
  }

  // 当排序下拉框为默认“按先后顺序”且筛选器本身带排序语义（礼金最多/最少）时，保留筛选器顺序
  if (sortBy === "default" && ORDERING_FILTER_IDS.has(filterId)) {
    return result;
  }

  return sortGiftsForStats(result, { sortBy, surnames });
}

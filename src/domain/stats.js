import { PAYMENT_TYPES } from "../config/paymentTypes.js";
import { Registry } from "../core/registry.js";
import { fromCents, toCents } from "../shared/money.js";
import { hasRemarkData, normalizeRemarkData } from "./remark.js";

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

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { computeStatistics, createStatsFilterRegistry } from "../src/domain/stats.js";
import { processPdfData } from "../src/services/export/pdf/pageRenderers.js";

describe("stats 与 PDF 数据预处理", () => {
  const gifts = [
    { id: 1, data: { name: "甲", amount: 100.1, type: "现金", remarkData: { gift: "茶" } } },
    { id: 2, data: { name: "乙", amount: 200.2, type: "微信", remarkData: { custom: "朋友" } } },
    { id: 3, data: { name: "丙", amount: 500, type: "支付宝", abolished: true, remarkData: { custom: "作废备注" } } },
    { id: 4, data: { name: "丁", amount: 50.3, type: "现金" } },
  ];

  it("统计汇总排除作废记录且无浮点偏差", () => {
    const stats = computeStatistics(gifts);
    assert.equal(stats.totalGivers, 3);
    assert.equal(stats.totalAmount, 350.6);
    assert.equal(stats.byType["现金"], 150.4);
    assert.equal(stats.byType["微信"], 200.2);
    assert.equal(stats.byType["支付宝"], 0);
    assert.equal(stats.abolishedCount, 1);
    assert.equal(stats.abolishedAmount, 500);
  });

  it("筛选注册表支持排序与渠道筛选", () => {
    const reg = createStatsFilterRegistry();
    assert.deepEqual(
      reg
        .get("max-amount")
        .apply(gifts)
        .map((g) => g.id),
      [3, 2, 1, 4]
    );
    assert.deepEqual(
      reg
        .get("has-gifts")
        .apply(gifts)
        .map((g) => g.id),
      [1]
    );
    assert.deepEqual(
      reg
        .get("abolished")
        .apply(gifts)
        .map((g) => g.id),
      [3]
    );
    assert.deepEqual(
      reg
        .get("type:cash")
        .apply(gifts)
        .map((g) => g.id),
      [1, 4]
    );
  });

  it("PDF 数据预处理排除作废记录的汇总、备注与页数", () => {
    const rows = [
      { name: "甲", amount: 100, type: "现金", remark: "备注1", abolished: false },
      { name: "乙", amount: 999, type: "微信", remark: "应排除", abolished: true },
      { name: "丙", amount: 200, type: "现金", remark: "备注3", abolished: false },
    ];
    const processed = processPdfData(rows, 2);
    assert.equal(processed.totalItems, 2);
    assert.equal(processed.grandTotal, 300);
    assert.equal(processed.mainContentTotalPages, 1);
    assert.deepEqual(processed.summary, { 现金: { count: 2, total: 300 } });
    assert.deepEqual(processed.remarks, [
      { name: "甲", remark: "备注1", position: "第1页第1人" },
      { name: "丙", remark: "备注3", position: "第1页第2人" },
    ]);
  });
});

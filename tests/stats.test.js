import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  computeStatistics,
  createStatsFilterRegistry,
  filterAndSortStatsGifts,
  parseSurnameList,
  sortGiftsForStats,
} from "../src/domain/stats.js";
import { ExportService } from "../src/services/export/exportService.js";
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

  it("统计排序规则：显式排序号优先，同级按先后/金额降序/优先姓氏（含复姓与拼音附后）", () => {
    assert.deepEqual(parseSurnameList("张, 李，张、王, "), ["张", "李", "王"]);

    const list = [
      { id: 1, guestLevelWeight: 0, levelUpdateTime: 0, data: { name: "王五", amount: 300, type: "现金", guestLevel: 0 } },
      { id: 2, guestLevelWeight: 99, levelUpdateTime: 10, data: { name: "赵六", amount: 100, type: "现金", guestLevel: 99 } }, // 排序2
      { id: 3, guestLevelWeight: 0, levelUpdateTime: 0, data: { name: "张三", amount: 500, type: "微信", guestLevel: 0 } },
      { id: 4, guestLevelWeight: 100, levelUpdateTime: 5, data: { name: "陈一", amount: 50, type: "现金", guestLevel: 100 } }, // 排序1
      { id: 5, guestLevelWeight: 0, levelUpdateTime: 0, data: { name: "欧阳修", amount: 200, type: "现金", guestLevel: 0 } },
      { id: 6, guestLevelWeight: 0, levelUpdateTime: 0, data: { name: "李四", amount: 200, type: "现金", guestLevel: 0 } },
      { id: 7, guestLevelWeight: 0, levelUpdateTime: 0, data: { name: "欧阳锋", amount: 200, type: "微信", guestLevel: 0 } },
      { id: 8, guestLevelWeight: 0, levelUpdateTime: 0, data: { name: "欧明", amount: 200, type: "现金", guestLevel: 0 } },
    ];

    // 按先后顺序：排序1(4) -> 排序2(2) -> 普宾按 id(1,3,5,6,7,8)
    assert.deepEqual(
      sortGiftsForStats(list, { sortBy: "default" }).map((g) => g.id),
      [4, 2, 1, 3, 5, 6, 7, 8]
    );

    // 礼金金额（多的在前）：排序1(4) -> 排序2(2) -> 普宾按金额降序(3:500, 1:300, 5/6/7/8:200按id)
    assert.deepEqual(
      sortGiftsForStats(list, { sortBy: "amount-desc" }).map((g) => g.id),
      [4, 2, 3, 1, 5, 6, 7, 8]
    );

    // 按姓氏（支持逗号分隔、复姓最长前缀优先、未命中按拼音附后）
    assert.deepEqual(
      sortGiftsForStats(list, { sortBy: "surname", surnames: "张，欧阳, 欧" }).map((g) => g.id),
      [4, 2, 3, 5, 7, 8, 6, 1]
    );

    // 按姓氏留空：普宾按拼音姓氏排列（李 < 欧 < 王 < 张）
    assert.deepEqual(
      sortGiftsForStats(list, { sortBy: "surname", surnames: "" }).map((g) => g.id),
      [4, 2, 6, 5, 7, 8, 1, 3]
    );

    // 组合筛选 + 排序 + 搜索，且默认排序保留 min-amount 筛选器的升序
    const reg = createStatsFilterRegistry();
    assert.deepEqual(
      filterAndSortStatsGifts(list, { filterId: "type:cash", sortBy: "amount-desc" }, reg).map((g) => g.id),
      [4, 2, 1, 5, 6, 8]
    );
    assert.deepEqual(
      filterAndSortStatsGifts(list, { filterId: "min-amount", sortBy: "default" }, reg).map((g) => g.id),
      [4, 2, 5, 6, 7, 8, 1, 3]
    );
    assert.deepEqual(
      filterAndSortStatsGifts(list, { filterId: "all", sortBy: "default", keyword: "欧阳" }, reg).map((g) => g.id),
      [5, 7]
    );
  });

  it("ExportService 支持按传入的自定义顺序/筛选列表准备并导出 PDF", async () => {
    const exported = [];
    const state = {
      currentEvent: { id: 1, name: "婚宴", printOptions: { pdfEngine: "browser" } },
      gifts,
      isExporting: false,
      totalAmountCache: 350.6,
      totalGiversCache: 3,
    };
    const store = {
      get: (k) => state[k],
      setState: (patch) => Object.assign(state, patch),
    };
    const svc = new ExportService({
      store,
      bus: { emit: () => {} },
      registry: {
        has: (id) => id === "browser",
        get: () => ({
          export: async (payload) => {
            exported.push(payload);
            return { ok: true };
          },
        }),
      },
      giftService: { ensureAllDecrypted: async () => {}, ensureRangeDecrypted: async () => {} },
      eventService: {},
      sessionStorage: { hasPrintSetupShown: () => true },
    });

    const customOrdered = [gifts[1], gifts[0]]; // 乙(200.2), 甲(100.1)
    const prep = await svc.preparePrint({ gifts: customOrdered });
    assert.equal(prep.ok, true);
    assert.equal(prep.chunks.length, 1);
    assert.deepEqual(
      prep.chunks[0].giftsSubset.map((g) => g.id),
      [2, 1]
    );
    assert.equal(prep.chunks[0].grandTotalAmount, 300.3);
    assert.equal(prep.chunks[0].grandTotalGivers, 2);

    const res = await svc.runPrintExport(prep.chunks[0]);
    assert.equal(res.ok, true);
    assert.equal(exported.length, 1);
    assert.deepEqual(
      exported[0].giftsSubset.map((g) => g.id),
      [2, 1]
    );
    assert.equal(exported[0].grandTotalAmount, 300.3);

    // 仅含已作废记录时拒绝导出
    const emptyPrep = await svc.preparePrint({ gifts: [gifts[2]] });
    assert.equal(emptyPrep.ok, false);
    assert.ok(emptyPrep.info);
  });
});

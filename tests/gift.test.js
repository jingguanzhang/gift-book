import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildGiftRecordForPersistence,
  compareGiftsByLevel,
  computeTotals,
  createGiftSnapshot,
  detectDuplicateGift,
  getEffectiveGuestLevel,
  getGuestLevelName,
  guestLevelToRank,
  rankToGuestLevel,
  searchGiftsByName,
  validateGiftInput,
} from "../src/domain/gift.js";
import {
  buildGiftSlotLayout,
  clampPage,
  formatPositionLabel,
  getInitialPage,
  getPageForIndex,
  getRecordIndexRangeForSlotPage,
  getTotalPages,
  groupPageSlots,
} from "../src/domain/pagination.js";
import { formatVerticalName, maskName } from "../src/shared/privacy.js";

describe("gift 领域规则", () => {
  it("按等级降序 -> levelUpdateTime 降序 -> id 升序排列", () => {
    const list = [
      { id: 1, guestLevelWeight: 0, levelUpdateTime: 0 },
      { id: 2, guestLevelWeight: 5, levelUpdateTime: 100 },
      { id: 3, guestLevelWeight: 5, levelUpdateTime: 200 },
      { id: 4, guestLevelWeight: 10, levelUpdateTime: 50 },
      { id: 5, guestLevelWeight: 0, levelUpdateTime: 0 },
    ];
    list.sort(compareGiftsByLevel);
    assert.deepEqual(
      list.map((x) => x.id),
      [4, 3, 2, 1, 5]
    );
  });

  it("持久化记录不包含明文 data", () => {
    const persisted = buildGiftRecordForPersistence(
      { id: 1, eventId: 2, guestLevelWeight: 3, levelUpdateTime: 4, data: { name: "明文" }, _needsDecrypt: false },
      { encryptedData: "CIPHER" }
    );
    assert.equal("data" in persisted, false);
    assert.equal("_needsDecrypt" in persisted, false);
    assert.equal(persisted.encryptedData, "CIPHER");
  });

  it("录入校验：收款类型为“其他”时必须填写自定义备注", () => {
    assert.equal(validateGiftInput({ name: "张三", amountStr: "100", type: "其他", remarkData: {} }).valid, false);
    assert.equal(validateGiftInput({ name: "张三", amountStr: "100", type: "其他", remarkData: { gift: "酒" } }).valid, false);
    assert.equal(validateGiftInput({ name: "张三", amountStr: "100", type: "其他", remarkData: { custom: "银行卡" } }).valid, true);
    assert.equal(validateGiftInput({ name: "张三", amountStr: "-1", type: "现金", remarkData: {} }).valid, false);
  });

  it("重名/重复检测、汇总与搜索", () => {
    const gifts = [
      { id: 1, data: { name: "张三", amount: 100.1 } },
      { id: 2, data: { name: "李四", amount: 200.2, abolished: true } },
      { id: 3, data: { name: "张三丰", amount: 500.2 } },
    ];
    assert.deepEqual(detectDuplicateGift(gifts, "张三", 100.1), { nameExists: true, exactMatchExists: true });
    assert.deepEqual(detectDuplicateGift(gifts, "张三", 200), { nameExists: true, exactMatchExists: false });
    assert.deepEqual(detectDuplicateGift(gifts, "王五", 100), { nameExists: false, exactMatchExists: false });
    assert.deepEqual(computeTotals(gifts), { totalAmount: 600.3, totalGivers: 2 });
    assert.deepEqual(
      searchGiftsByName(gifts, "张三").map((r) => r.originalIndex),
      [0, 2]
    );
  });

  it("快照深拷贝 remarkData", () => {
    const src = { name: "张三", amount: 100, type: "现金", remarkData: { gift: "酒" }, timestamp: "t" };
    const snap = createGiftSnapshot(src);
    src.remarkData.gift = "茶";
    assert.equal(snap.remarkData.gift, "酒");
  });

  it("guestLevel 与排序号 1..100 双向转换与 guest-level-select 一致", () => {
    assert.equal(guestLevelToRank(0), null);
    assert.equal(guestLevelToRank(100), 1);
    assert.equal(getGuestLevelName(100), "排序1");
    assert.equal(guestLevelToRank(99), 2);
    assert.equal(guestLevelToRank(1), 100);
    assert.equal(getGuestLevelName(1), "排序100");
    assert.equal(guestLevelToRank(-1), null);
    assert.equal(guestLevelToRank(101), null);

    assert.deepEqual(rankToGuestLevel(""), { valid: true, level: 0 });
    assert.deepEqual(rankToGuestLevel("  "), { valid: true, level: 0 });
    assert.deepEqual(rankToGuestLevel(null), { valid: true, level: 0 });
    assert.deepEqual(rankToGuestLevel("1"), { valid: true, level: 100 });
    assert.deepEqual(rankToGuestLevel(100), { valid: true, level: 1 });
    assert.equal(rankToGuestLevel("0").valid, false);
    assert.equal(rankToGuestLevel("101").valid, false);
    assert.equal(rankToGuestLevel("1.5").valid, false);
    assert.equal(rankToGuestLevel("abc").valid, false);

    assert.equal(getEffectiveGuestLevel({ guestLevelWeight: 80, data: { guestLevel: 100 } }), 100);
    assert.equal(getEffectiveGuestLevel({ guestLevelWeight: 80, data: {} }), 80);
    assert.equal(getEffectiveGuestLevel({ data: {} }), 0);
  });
});

describe("pagination 与 privacy 工具", () => {
  it("分页计算", () => {
    assert.equal(getTotalPages(0, 12), 1);
    assert.equal(getTotalPages(13, 12), 2);
    assert.equal(getInitialPage(25, 12, false), 3);
    assert.equal(getInitialPage(25, 12, true), 1);
    assert.equal(clampPage(99, 24, 12), 2);
    assert.equal(getPageForIndex(12, 12), 2);
    assert.equal(formatPositionLabel(12, 12), "第2页第1人");
  });

  it("含礼品双列槽位分页：同页向后合并，跨页空间不足时拆分为礼金与礼品并各自保留姓名", () => {
    const entries = [
      { id: 1, data: { name: "甲", amount: 100 } },
      { id: 2, data: { name: "乙", amount: 200, remarkData: { gift: "茅台" } } },
      { id: 3, data: { name: "丙", amount: 300, remarkData: { gift: "茶具\n礼盒" } } },
    ];
    // 共 5 列（甲=1, 乙=2, 丙=2），每页 4 列 -> 第1页 [甲, 乙金, 乙品, 丙金]，第2页 [丙品]
    const layout = buildGiftSlotLayout(entries, 4);
    assert.equal(layout.totalSlots, 5);
    assert.equal(layout.totalPages, 2);
    assert.deepEqual(layout.recordSlotStart, [0, 1, 3]);

    const p1Groups = groupPageSlots(layout.pages[0]);
    assert.deepEqual(
      p1Groups.map((g) => ({ name: g.data.name, span: g.span, startCol: g.startCol, kinds: g.slots.map((s) => s.kind) })),
      [
        { name: "甲", span: 1, startCol: 0, kinds: ["money"] },
        { name: "乙", span: 2, startCol: 1, kinds: ["money", "gift"] },
        { name: "丙", span: 1, startCol: 3, kinds: ["money"] },
      ]
    );
    const p2Groups = groupPageSlots(layout.pages[1]);
    assert.deepEqual(
      p2Groups.map((g) => ({ name: g.data.name, span: g.span, startCol: g.startCol, kinds: g.slots.map((s) => s.kind) })),
      [{ name: "丙", span: 1, startCol: 0, kinds: ["gift"] }]
    );

    assert.deepEqual(getRecordIndexRangeForSlotPage(layout, 1), { start: 0, end: 3 });
    assert.deepEqual(getRecordIndexRangeForSlotPage(layout, 2), { start: 2, end: 3 });
  });

  it("姓名脱敏与两字竖排间距", () => {
    assert.equal(maskName("张三", false, false), "张三");
    assert.equal(maskName("张三", true, true), "张三");
    assert.equal(maskName("张", true, false), "张");
    assert.equal(maskName("张三", true, false), "张**");
    assert.equal(maskName("张三丰", true, false), "张**");
    assert.equal(maskName("欧阳修远", true, false), "欧阳**");
    assert.equal(formatVerticalName("张三"), "张\u3000三");
    assert.equal(formatVerticalName("张三丰"), "张三丰");
  });
});

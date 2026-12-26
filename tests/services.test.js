import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { APP_EVENTS, EventBus } from "../src/core/eventBus.js";
import { Registry } from "../src/core/registry.js";
import { createAppStore } from "../src/core/store.js";
import {
  buildCustomStyleDiff,
  extractCustomFontNames,
  resolveFieldFontFamily,
  resolvePdfStyles,
  resolveRemarkDisplay,
  STYLE_FIELD_CONFIGS,
} from "../src/domain/style.js";
import { openGiftDetailModal } from "../src/features/giftDetail/giftDetailModal.js";
import { bindTimelineEvents } from "../src/features/giftDetail/historyTimeline.js";
import { openEditRemarksModal } from "../src/features/giftDetail/inlineEditors.js";
import { HeaderView } from "../src/features/header/headerView.js";
import { GiftService } from "../src/services/giftService.js";
import { hasCacheApi, hasLocalFontsApi } from "../src/shared/env.js";
import { escapeHtml } from "../src/shared/escape.js";
import { ModalManager } from "../src/ui/modal.js";

function createFakeCrypto() {
  return {
    encrypt: (data, key) => `${key}::${JSON.stringify(data)}`,
    decrypt: (cipher, key) => {
      if (typeof cipher !== "string" || !cipher.startsWith(`${key}::`)) return null;
      return JSON.parse(cipher.slice(key.length + 2));
    },
    hash: (p) => `hash_${p}`,
  };
}

describe("style 领域逻辑与转义", () => {
  it("diff 仅保留非默认值并记录已选 fontFamily，不保存全量 localFonts", () => {
    const familyMap = new Map([["STSongti-SC-Regular", "Songti SC"]]);
    const diff = buildCustomStyleDiff(
      "theme-festive",
      {
        name: { size: "20", color: "#333333", font: "" },
        type: { size: "24", color: "#cc0000", font: "STSongti-SC-Regular" },
        pageInfo: { themeColor: "#000000", baseColor: "#1f2937", font: "" },
      },
      familyMap
    );
    assert.deepEqual(diff, {
      type: { font: "STSongti-SC-Regular", fontFamily: "Songti SC", size: 24 },
      pageInfo: { themeColor: "#000000" },
    });
    assert.equal(resolveFieldFontFamily(diff, "type"), "Songti SC");
    // 兼容旧版 customStyle.localFonts
    assert.equal(
      resolveFieldFontFamily({ name: { font: "LegacyPS" }, localFonts: [{ postscriptName: "LegacyPS", family: "LegacyFam" }] }, "name"),
      "LegacyFam"
    );
  });

  it("resolvePdfStyles 按主题回退默认值", () => {
    const solemn = resolvePdfStyles("theme-solemn", {});
    assert.equal(solemn.label.color, "#000000");
    assert.equal(solemn.pageInfo.themeColor, "#000000");
    assert.equal(solemn.pageInfo.baseColor, "#000000");
    assert.equal(solemn.remarkMeta.color, "#000000");

    const festive = resolvePdfStyles("theme-festive", {});
    assert.equal(festive.remarkMeta.color, "#555555");
  });

  it("小字样式、备注显示开关与本地 PDF 兜底字体 diff 及提取", () => {
    assert.ok(STYLE_FIELD_CONFIGS.some((c) => c.key === "remarkMeta"));
    assert.deepEqual(resolveRemarkDisplay({}), { address: true, relation: true, phone: true });
    assert.deepEqual(resolveRemarkDisplay({ remarkDisplay: { address: false, phone: false } }), {
      address: false,
      relation: true,
      phone: false,
    });

    const familyMap = new Map([
      ["NotoSerifSC-Regular", "Noto Serif SC"],
      ["SimSun", "SimSun"],
    ]);
    const diff = buildCustomStyleDiff(
      "theme-festive",
      {
        remarkMeta: { size: "12", color: "#222222", font: "NotoSerifSC-Regular" },
        pdfFallback: { font: "SimSun" },
        remarkDisplay: { address: true, relation: false, phone: true },
      },
      familyMap
    );
    assert.deepEqual(diff, {
      remarkMeta: { size: 12, color: "#222222", font: "NotoSerifSC-Regular", fontFamily: "Noto Serif SC" },
      pdfFallback: { font: "SimSun", fontFamily: "SimSun" },
      remarkDisplay: { relation: false },
    });
    const names = extractCustomFontNames(diff);
    assert.equal(names.remarkMeta, "NotoSerifSC-Regular");
    assert.equal(names.fallback, "SimSun");

    // 全部勾选显示时不写入 remarkDisplay
    const allShown = buildCustomStyleDiff("theme-festive", {
      remarkDisplay: { address: true, relation: true, phone: true },
    });
    assert.equal("remarkDisplay" in allShown, false);
  });

  it("escapeHtml 转义危险字符", () => {
    assert.equal(escapeHtml(`<img src=x onerror="alert('1')">&`), "&lt;img src=x onerror=&quot;alert(&#39;1&#39;)&quot;&gt;&amp;");
  });
});

describe("GiftService 解密守卫与切换取消", () => {
  it("ensureAllDecrypted 在后台解密前确保全部记录可读且总额准确", async () => {
    const crypto = createFakeCrypto();
    const store = createAppStore();
    const bus = new EventBus();
    const rawGifts = Array.from({ length: 30 }, (_, i) => ({
      id: i + 1,
      eventId: 1,
      guestLevelWeight: 0,
      levelUpdateTime: 0,
      encryptedData: crypto.encrypt({ name: `宾客${i + 1}`, amount: 100, type: "现金" }, "pw"),
    }));

    const giftRepo = { fetchOrderedByEvent: async () => rawGifts };
    const authService = { verify: async () => "pw" };
    const service = new GiftService({ store, bus, giftRepo, crypto, authService });

    store.setState({
      sessionVersion: 1,
      currentEvent: { id: 1, endDateTime: "2099-01-01T00:00", startDateTime: "2020-01-01T00:00", itemsPerPage: 12 },
      currentPassword: "pw",
    });

    await service.loadForCurrentEvent();
    // 初始仅解密最后一页（第 3 页，索引 24..29 共 6 条）
    assert.equal(store.get("currentPage"), 3);
    assert.equal(store.get("allDecrypted"), false);
    assert.equal(store.get("totalGiversCache"), 6);

    await service.ensureAllDecrypted();
    assert.equal(store.get("allDecrypted"), true);
    assert.equal(store.get("totalGiversCache"), 30);
    assert.equal(store.get("totalAmountCache"), 3000);
  });

  it("GiftService 新增/修改礼品备注后按槽位计算页数并定位到对应页", async () => {
    const crypto = createFakeCrypto();
    const store = createAppStore();
    const bus = new EventBus();
    let nextId = 1;
    const giftRepo = {
      fetchOrderedByEvent: async () => [],
      create: async () => nextId++,
      update: async () => {},
    };
    const service = new GiftService({ store, bus, giftRepo, crypto, authService: { verify: async () => "pw" } });
    store.setState({
      sessionVersion: 1,
      currentEvent: { id: 1, endDateTime: "2099-01-01T00:00", startDateTime: "2020-01-01T00:00", itemsPerPage: 6 },
      currentPassword: "pw",
    });
    await service.loadForCurrentEvent();

    for (let i = 0; i < 3; i++) {
      await service.addGift({ name: `宾客${i}`, amount: 100, type: "现金", remarkData: { gift: "礼盒" } });
    }
    // 3 条含礼品记录 = 6 列 = 第 1 页
    assert.equal(store.get("currentPage"), 1);
    assert.equal(service.goToPage(2), false);

    // 第 4 条落入第 2 页
    await service.addGift({ name: "宾客3", amount: 200, type: "现金", remarkData: {} });
    assert.equal(store.get("currentPage"), 2);

    // 移除第 1 条礼品备注 -> 总列数缩回 6 -> 当前页回退到第 1 页
    await service.updateGift(0, { remarkData: {} }, "清除礼品", "remark");
    assert.equal(store.get("currentPage"), 1);
  });

  it("切换事项递增 sessionVersion 后旧加载结果不会污染新状态", async () => {
    const crypto = createFakeCrypto();
    const store = createAppStore();
    const bus = new EventBus();
    let resolveSlowFetch;
    const giftRepo = {
      fetchOrderedByEvent: () => new Promise((r) => (resolveSlowFetch = r)),
    };
    const service = new GiftService({ store, bus, giftRepo, crypto, authService: {} });

    store.setState({ sessionVersion: 1, currentEvent: { id: 1 }, currentPassword: "pw" });
    const loadPromise = service.loadForCurrentEvent();

    // 在查询完成前切换到新事项
    store.setState({ sessionVersion: 2, currentEvent: { id: 2 }, gifts: [] });
    resolveSlowFetch([{ id: 99, eventId: 1, encryptedData: crypto.encrypt({ name: "旧数据", amount: 1 }, "pw") }]);
    await loadPromise;

    assert.equal(store.get("gifts").length, 0);
  });

  it("EventBus 与 Registry 基本契约", () => {
    const bus = new EventBus();
    let seen = 0;
    const off = bus.on(APP_EVENTS.PAGE_CHANGED, ({ page }) => (seen = page));
    bus.emit(APP_EVENTS.PAGE_CHANGED, { page: 2 });
    off();
    bus.emit(APP_EVENTS.PAGE_CHANGED, { page: 5 });
    assert.equal(seen, 2);

    const reg = new Registry("demo").register("a", { id: "a" });
    assert.equal(reg.has("a"), true);
    assert.deepEqual(reg.get("a"), { id: "a" });
  });

  it("ModalManager.triggerRole('secondary') 跳过 role='action' 辅助按钮，避免 Esc 误触作废/跳转", () => {
    const makeClassList = (initial = []) => {
      const set = new Set(initial);
      return {
        add: (...c) => c.forEach((x) => set.add(x)),
        remove: (...c) => c.forEach((x) => set.delete(x)),
        toggle: (c, force) => (force === undefined ? (set.has(c) ? set.delete(c) : set.add(c)) : force ? set.add(c) : set.delete(c)),
        contains: (c) => set.has(c),
      };
    };
    const makeEl = (tag = "div") => {
      const el = {
        tagName: tag.toUpperCase(),
        className: "",
        textContent: "",
        dataset: {},
        disabled: false,
        style: {},
        children: [],
        listeners: {},
        classList: makeClassList(),
        appendChild(c) { this.children.push(c); return c; },
        addEventListener(ev, fn) { (this.listeners[ev] ||= []).push(fn); },
        click() { (this.listeners.click || []).forEach((fn) => fn()); },
        querySelector(sel) {
          const m = sel.match(/^button\[data-role="(.+)"\]$/);
          if (m) return this.children.find((c) => c.tagName === "BUTTON" && c.dataset.role === m[1]) || null;
          if (sel === "button:last-child") return [...this.children].reverse().find((c) => c.tagName === "BUTTON") || null;
          return null;
        },
        set innerHTML(_) { this.children = []; },
      };
      return el;
    };

    const prevDocument = globalThis.document;
    const prevNode = globalThis.Node;
    globalThis.Node = class {};
    globalThis.document = { body: { style: {} }, createElement: (t) => makeEl(t) };
    try {
      const container = makeEl();
      const modal = new ModalManager({
        container,
        dialog: makeEl(),
        titleEl: makeEl(),
        contentEl: makeEl(),
        actionsEl: makeEl(),
      });
      const clicked = [];
      modal.open({
        title: "详情",
        content: "",
        actions: [
          { text: "作废此记录", role: "action", keepOpen: true, handler: () => clicked.push("abolish") },
          { text: "关闭", role: "secondary", handler: () => clicked.push("close") },
        ],
      });
      assert.equal(modal.triggerRole("secondary"), true);
      assert.deepEqual(clicked, ["close"]);
      assert.equal(modal.isOpen(), false);
    } finally {
      globalThis.document = prevDocument;
      globalThis.Node = prevNode;
    }
  });

  it("hasCacheApi 与 hasLocalFontsApi 在属性存在但值为 undefined 时返回 false", () => {
    const prevWindow = globalThis.window;
    try {
      globalThis.window = { caches: undefined, queryLocalFonts: undefined };
      assert.equal(hasCacheApi(), false);
      assert.equal(hasLocalFontsApi(), false);

      globalThis.window = { caches: {}, queryLocalFonts: () => Promise.resolve([]) };
      assert.equal(hasCacheApi(), true);
      assert.equal(hasLocalFontsApi(), true);
    } finally {
      globalThis.window = prevWindow;
    }
  });

  it("HeaderView 在白事主题下移除右上角支持按钮且禁止打开弹窗，切回喜事或离开事项后恢复原位", () => {
    const makeNode = (id) => ({
      id,
      parentNode: null,
      hidden: false,
      innerHTML: "",
      textContent: "",
      classList: {
        set: new Set(),
        add(c) { this.set.add(c); },
        remove(c) { this.set.delete(c); },
        toggle(c) { this.set.has(c) ? this.set.delete(c) : this.set.add(c); },
        contains(c) { return this.set.has(c); },
      },
      addEventListener() {},
      replaceWith(next) {
        const p = this.parentNode;
        if (!p) return;
        const idx = p.children.indexOf(this);
        if (idx !== -1) {
          p.children[idx] = next;
          next.parentNode = p;
          this.parentNode = null;
        }
      },
    });
    const toolbar = { children: [] };
    const append = (n) => { n.parentNode = toolbar; toolbar.children.push(n); return n; };
    const supportBtn = append(makeNode("support-btn"));
    supportBtn.hidden = true;
    const fullscreenBtn = append(makeNode("fullscreen-btn"));

    const prevDocument = globalThis.document;
    const prevWindow = globalThis.window;
    globalThis.document = { createComment: () => makeNode("comment-anchor") };
    globalThis.window = { addEventListener() {} };
    try {
      const bus = new EventBus();
      let modalOpened = 0;
      const modal = {
        open() {
          modalOpened += 1;
          return { contentEl: { querySelectorAll: () => [] } };
        },
      };
      const header = new HeaderView({
        titleEl: makeNode("title"),
        triggerEl: makeNode("trigger"),
        dropdownEl: makeNode("dropdown"),
        supportBtn,
        bus,
        modal,
        handlers: {},
      });

      // 初始化完成前保持未挂载，避免刷新白事页面闪烁
      assert.equal(supportBtn.parentNode, null);
      assert.equal(toolbar.children.includes(supportBtn), false);

      // 首页 / 喜事事项：挂载在全屏按钮之前
      header.applyTheme("theme-festive");
      assert.deepEqual(toolbar.children, [supportBtn, fullscreenBtn]);
      assert.equal(supportBtn.hidden, false);
      header.openSupportModal();
      assert.equal(modalOpened, 1);

      // 进入白事事项：从 DOM 卸载且无法打开弹窗
      bus.emit(APP_EVENTS.EVENT_ENTERED, { event: { name: "追悼会", theme: "theme-solemn" } });
      assert.equal(supportBtn.parentNode, null);
      assert.equal(toolbar.children.includes(supportBtn), false);
      assert.equal(toolbar.children[1], fullscreenBtn);
      header.openSupportModal();
      assert.equal(modalOpened, 1);

      // 离开事项返回首页：恢复原位
      bus.emit(APP_EVENTS.EVENT_LEFT, {});
      assert.deepEqual(toolbar.children, [supportBtn, fullscreenBtn]);
      assert.equal(supportBtn.hidden, false);

      // 喜事中导入白事备份（EVENT_STYLE_CHANGED）：再次卸载
      bus.emit(APP_EVENTS.EVENT_STYLE_CHANGED, { event: { name: "追悼会", theme: "theme-solemn" } });
      assert.equal(supportBtn.parentNode, null);
    } finally {
      globalThis.document = prevDocument;
      globalThis.window = prevWindow;
    }
  });
});

describe("统计与详情弹窗返回链路", () => {
  it("从统计打开详情时，右上角关闭（onDismiss）与「返回统计」均返回统计，改等级后不丢返回入口", async () => {
    const giftData = { name: "张三", amount: 100, type: "现金", guestLevel: 0, abolished: false, remarkData: {}, timestamp: 1735689600000 };
    const store = { get: (key) => (key === "gifts" ? [{ id: "g1", data: giftData }] : undefined) };
    const giftService = {
      updateGuestLevel: async () => ({ ok: true, unchanged: false, newLevelName: "排序1", newIndex: 0 }),
    };

    const levelSelect = {
      value: "100",
      listeners: {},
      addEventListener(ev, fn) {
        this.listeners[ev] = fn;
      },
    };
    const contentEl = {
      querySelector: (sel) => (sel === "#guest-level-select" ? levelSelect : null),
    };
    const calls = [];
    const modal = {
      open: (opts) => {
        calls.push(opts);
        return { contentEl };
      },
    };

    let returned = 0;
    const onReturnStats = () => {
      returned += 1;
    };

    openGiftDetailModal({ giftIndex: 0, fromStats: true, store, giftService, modal, notify: () => {}, onReturnStats });
    assert.equal(calls.length, 1);
    // 底部按钮仍是「返回统计」
    assert.equal(calls[0].actions[0].text, "返回统计");
    calls[0].actions[0].handler();
    assert.equal(returned, 1);
    // 右上角关闭走 onDismiss 返回统计，而非直接关掉全部弹窗
    assert.equal(typeof calls[0].onDismiss, "function");
    calls[0].onDismiss();
    assert.equal(returned, 2);

    // 修改宾客等级后重开的详情仍保留「返回统计」与 onDismiss 返回
    await levelSelect.listeners.change();
    assert.equal(calls.length, 2);
    assert.equal(calls[1].actions[0].text, "返回统计");
    assert.equal(typeof calls[1].onDismiss, "function");
    calls[1].onDismiss();
    assert.equal(returned, 3);

    // 非统计来源打开详情时不注册返回回调（关闭即正常关闭）
    openGiftDetailModal({ giftIndex: 0, fromStats: false, store, giftService, modal, notify: () => {}, onReturnStats });
    assert.ok(!calls[2].onDismiss);
  });

  it("详情内嵌套弹窗（修改备注 / 历史快照）右上角关闭返回详情页", () => {
    const calls = [];
    const modal = {
      open: (opts) => {
        calls.push(opts);
        return { contentEl: { querySelectorAll: () => [] } };
      },
    };
    let back = 0;
    const onBack = () => {
      back += 1;
    };

    openEditRemarksModal({ giftIndex: 0, giftData: { remarkData: {} }, giftService: {}, modal, notify: () => {}, onBack });
    assert.equal(calls[0].onDismiss, onBack);
    calls[0].onDismiss();
    assert.equal(back, 1);

    const snapshotBtn = {
      dataset: { historyIndex: "0" },
      listeners: {},
      addEventListener(ev, fn) {
        this.listeners[ev] = fn;
      },
    };
    const history = [
      { timestamp: 1735689600000, changeLog: "首次录入", snapshot: { name: "张三", amount: 100, type: "现金", guestLevel: 0, remarkData: {} } },
    ];
    bindTimelineEvents({ container: { querySelectorAll: () => [snapshotBtn] }, history, modal, onBack });
    snapshotBtn.listeners.click();
    assert.equal(calls.length, 2);
    assert.equal(calls[1].onDismiss, onBack);
    calls[1].onDismiss();
    assert.equal(back, 2);
  });
});

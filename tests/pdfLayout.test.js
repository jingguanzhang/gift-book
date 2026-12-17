import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, it } from "node:test";
import { ASSETS, CONFIG } from "../src/config/constants.js";
import { getTheme, THEMES } from "../src/config/themes.js";
import { APP_EVENTS, EventBus } from "../src/core/eventBus.js";
import { createAppStore } from "../src/core/store.js";
import {
  formatCssFontFamily,
  resolveBottomNumericPlacement,
  resolveCornerMetaPlacement,
  STYLE_FIELD_CONFIGS,
} from "../src/domain/style.js";
import { EventAssetCache } from "../src/infra/imageCache.js";
import { waitForPrintResources } from "../src/services/export/browserPrintExporter.js";
import { GuestSyncService } from "../src/services/guestSyncService.js";
import { GiftRegistryPDF } from "../src/services/export/pdf/generator.js";
import { processPdfData, renderGiftsPages } from "../src/services/export/pdf/pageRenderers.js";
import {
  drawClampedHorizontalText,
  drawCornerVerticalText,
  hasFontGlyph,
  resolveCharFont,
  splitFontRuns,
  wrapPdfText,
} from "../src/services/export/pdf/textLayout.js";
import { SpeechService } from "../src/services/speechService.js";
import { StyleService } from "../src/services/styleService.js";
import { ThemeApplier } from "../src/ui/themeApplier.js";

const require = createRequire(import.meta.url);
const ROOT = new URL("../", import.meta.url);

describe("静态资源与主题配置一致性", () => {
  it("ASSETS 中声明的全部文件均存在且不再使用旧的模糊文件名", () => {
    for (const [key, relPath] of Object.entries(ASSETS)) {
      assert.ok(relPath.startsWith("./assets/"), `${key} 路径异常: ${relPath}`);
      assert.ok(existsSync(new URL(relPath, ROOT)), `缺失资源文件 (${key}): ${relPath}`);
      assert.doesNotMatch(relPath, /\/(bg|cover1|cover2|addme|support)\.jpg$/);
    }
    assert.ok(existsSync(new URL("./vendor/gridjs-mermaid.min.css", ROOT)));
  });

  it("喜事与白事主题拥有各自独立的封面/背景/封底资源且白事封面字色为浅色", () => {
    const festive = getTheme("theme-festive");
    const solemn = getTheme("theme-solemn");
    assert.equal(THEMES.length >= 2, true);
    assert.notEqual(festive.assets.coverFront, solemn.assets.coverFront);
    assert.notEqual(festive.assets.coverBack, solemn.assets.coverBack);
    assert.notEqual(festive.assets.pageBg, solemn.assets.pageBg);
    assert.equal(solemn.assets.coverFront, "./assets/cover-front-solemn.jpg");
    assert.equal(solemn.styleDefaults.coverText.color, "#ffffff");
    assert.equal(solemn.pdfDefaults.coverText.color, "#ffffff");
    assert.equal(festive.giftLabel, "贺礼");
    assert.equal(festive.giftItemLabel, "礼品");
    assert.equal(solemn.giftLabel, "礼金");
    assert.equal(solemn.giftItemLabel, "礼品");
  });

  it("SourceHanSerifCN-Heavy-LabelSubset.ttf 包含礼/贺/金/品/奠及常用红白事标签字形并保留兼容码位", () => {
    const fontkit = require("../vendor/fontkit.umd.min.js");
    const font = fontkit.create(readFileSync(new URL(ASSETS.fontLabel, ROOT)));
    assert.equal(font.familyName, "Source Han Serif CN Heavy");
    assert.equal(font.postscriptName, "SourceHanSerifCN-Heavy");
    assert.equal(font.unitsPerEm, 2048);
    assert.equal(font["OS/2"]?.usWeightClass, 900);
    for (const ch of "礼贺金品物祭奠仪挽吊唁囍禮簿丧赙喜寿随赠敬花圈联帛") {
      assert.equal(font.hasGlyphForCodePoint(ch.codePointAt(0)), true, `标签字体缺少字符: ${ch}`);
    }
    assert.equal(font.hasGlyphForCodePoint(0x2fa6), true);
    assert.equal(font.hasGlyphForCodePoint(0xf90a), true);
    assert.equal(font.hasGlyphForCodePoint(0x0020), true);
  });
});

describe("PDF 文本换行与字体回退", () => {
  const makeMockFont = (name, supportedChars, charWidth = 10) => ({
    name,
    widthOfTextAtSize: (s, sz) => Array.from(s).length * (sz / 10) * charWidth,
    embedder: {
      font: {
        hasGlyphForCodePoint: (cp) => supportedChars.has(String.fromCodePoint(cp)),
      },
    },
  });

  it("wrapPdfText 不再在中文字符之间插入多余空格并保留英文词间空格", () => {
    const mono = { widthOfTextAtSize: (s, sz) => Array.from(s).length * sz };
    const { lines } = wrapPdfText("老同学，送了茅台礼盒两瓶", mono, 10, 60);
    assert.deepEqual(lines, ["老同学，送了", "茅台礼盒两瓶"]);

    const mixed100 = wrapPdfText("Hello world 测试", mono, 10, 100);
    assert.deepEqual(mixed100.lines, ["Hello", "world 测试"]);

    const mixed110 = wrapPdfText("Hello world 测试", mono, 10, 110);
    assert.deepEqual(mixed110.lines, ["Hello world", "测试"]);
  });

  it("缺字时按回退链切换字体，全部缺失时去重记录到 missingChars", () => {
    const primary = makeMockFont("primary", new Set(["张", "三"]));
    const fallback = makeMockFont("fallback", new Set(["焜"]));
    const missing = new Set();

    assert.equal(hasFontGlyph(primary, "张"), true);
    assert.equal(hasFontGlyph(primary, "焜"), false);
    assert.equal(resolveCharFont("焜", primary, [fallback], missing), fallback);

    const runs = splitFontRuns("张焜東東三", primary, [fallback], missing);
    assert.deepEqual(
      runs.map((r) => [r.font.name, r.text]),
      [
        ["primary", "张"],
        ["fallback", "焜"],
        ["primary", "東東三"],
      ]
    );
    assert.deepEqual([...missing], ["東"]);
  });

  it("GiftRegistryPDF 端到端生成白事 PDF：焜自动回退不报错、仅缺失的繁体字被记录、保留原边距与白底黑线", async () => {
    const PDFLib = require("../vendor/pdf-lib.min.js");
    const fontkit = require("../vendor/fontkit.umd.min.js");
    const prevWindow = globalThis.window;
    const prevFetch = globalThis.fetch;

    globalThis.window = { PDFLib, fontkit };
    globalThis.fetch = async (url) => {
      const buf = readFileSync(new URL(url, ROOT));
      return { ok: true, status: 200, arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) };
    };

    try {
      const solemn = getTheme("theme-solemn");
      const gen = new GiftRegistryPDF({
        printCover: true,
        showCoverTitle: true,
        printAppendix: true,
        printSummary: true,
        printEndPage: true,
        coverImage: solemn.assets.coverFront,
        backgroundImage: solemn.assets.pageBg,
        backCoverImage: solemn.assets.coverBack,
        title: "先父李公追悼会",
        subtitle: "2026年12月17日",
        recorder: "李四",
        giftLabel: solemn.giftLabel,
        itemsPerPage: 12,
        giftBookStyles: solemn.pdfDefaults,
      });

      // 保持与原版一致的页边距，使表格外框与背景图四角花纹边框贴合重叠
      assert.deepEqual(gen.mainPageMargins, { top: 28, bottom: 35, left: 30, right: 30 });
      assert.deepEqual(gen.appendixMargins, { top: 70, bottom: 45, left: 60, right: 60 });

      const bytes = await gen.generate([
        { name: "张焜", amount: 500, type: "现金", remark: "老同学，送了花圈", amountText: "伍佰元整" },
        { name: "林東軍", amount: 1000, type: "微信", remark: null, amountText: "壹仟元整" },
      ]);
      assert.ok(bytes instanceof Uint8Array && bytes.length > 10000);
      const parsed = await PDFLib.PDFDocument.load(bytes);
      assert.equal(parsed.getPageCount(), 5);
      // 确认内页背景图与封面/封底均以标准 RGB JPEG 嵌入，无 8-bit 灰度置灰图
      const pdfLatin = Buffer.from(bytes).toString("latin1");
      assert.doesNotMatch(pdfLatin, /\/ColorSpace\s*\/DeviceGray/);
      // 焜 在 NotoSansSC-Medium-Subset.ttf 中存在，不应出现在缺失列表；東/軍 缺失应被记录
      assert.equal(gen.lastMissingChars.includes("焜"), false);
      assert.equal(gen.lastMissingChars.includes("東"), true);
      assert.equal(gen.lastMissingChars.includes("軍"), true);

      // 使用新子集化的“奠仪”作为标签时，生成无报错且“奠/仪”不缺失
      const genDian = new GiftRegistryPDF({
        printCover: false,
        printAppendix: false,
        printSummary: false,
        printEndPage: false,
        backgroundImage: solemn.assets.pageBg,
        giftLabel: "奠仪",
        itemsPerPage: 12,
        giftBookStyles: solemn.pdfDefaults,
      });
      const dianBytes = await genDian.generate([{ name: "张三", amount: 500, type: "现金", remark: null, amountText: "伍佰元整" }]);
      assert.ok(dianBytes instanceof Uint8Array && dianBytes.length > 1000);
      assert.deepEqual(genDian.lastMissingChars, []);
    } finally {
      globalThis.window = prevWindow;
      globalThis.fetch = prevFetch;
    }
  });
});

describe("语音播报提示与自定义 PDF 字体缓存", () => {
  it("SpeechService.preview 在无支持 / 无中文语音包 / 有中文语音包时返回对应状态", () => {
    const store = createAppStore();
    const unsupported = new SpeechService({
      store,
      speech: { isSupported: () => false, getChineseVoices: () => [], speak() {} },
    });
    assert.deepEqual(unsupported.preview(""), { ok: false, reason: "unsupported" });

    const spoken = [];
    const noVoice = new SpeechService({
      store,
      speech: { isSupported: () => true, getChineseVoices: () => [], speak: (t) => spoken.push(t) },
    });
    const resWarn = noVoice.preview("");
    assert.equal(resWarn.ok, true);
    assert.match(resWarn.warning, /中文语音包/);
    assert.equal(spoken.length, 1);

    const withVoice = new SpeechService({
      store,
      speech: { isSupported: () => true, getChineseVoices: () => [{ name: "zh", lang: "zh-CN" }], speak() {} },
    });
    const resOk = withVoice.preview("");
    assert.equal(resOk.ok, true);
    assert.equal(resOk.warning, undefined);
  });

  it("StyleService 保存本地 PDF 兜底字体、小字样式与显示开关，并在切换后清理旧缓存字体", async () => {
    const cache = new EventAssetCache();
    const fakeFile = { name: "legacy.ttf", size: 4, type: "font/ttf", arrayBuffer: async () => new Uint8Array([0, 1, 0, 0]).buffer };
    const saveRes = await cache.savePdfFont(1, fakeFile);
    assert.equal(saveRes.ok, true);
    assert.equal(saveRes.persisted, false);
    assert.deepEqual(await cache.getPdfFontBytes(1), new Uint8Array([0, 1, 0, 0]));

    const tooBig = await cache.savePdfFont(1, { name: "big.ttf", size: CONFIG.MAX_FONT_SIZE + 1 });
    assert.equal(tooBig.ok, false);

    let persistedEvent = null;
    const store = createAppStore();
    store.setState({ currentEvent: { id: 1, theme: "theme-festive", customPdfFontName: "legacy.ttf" } });
    const styleSvc = new StyleService({
      store,
      bus: { emit() {} },
      assetCache: {
        ...cache,
        getBackgroundUrl: async () => null,
        getCoverUrl: async () => null,
        deleteBackground: async () => {},
        deleteCover: async () => {},
        deletePdfFont: (id) => cache.deletePdfFont(id),
      },
      localFonts: { getFamilyMap: () => new Map([["STSongti-SC-Regular", "Songti SC"]]) },
      eventService: {
        persistCurrentEvent: async (ev) => {
          persistedEvent = ev;
        },
      },
      giftService: { reconcilePageAfterResize() {} },
    });
    const res = await styleSvc.saveStyleSettings({
      bgFile: null,
      bgRemoved: false,
      coverFile: null,
      coverRemoved: false,
      coverCustom: false,
      printOptions: {},
      styleValues: {
        pdfFallback: { font: "STSongti-SC-Regular" },
        remarkMeta: { size: "10", color: "#444444", font: "" },
        remarkDisplay: { address: true, relation: true, phone: false },
      },
      itemsPerPage: 12,
    });
    assert.equal(res.ok, true);
    assert.deepEqual(persistedEvent.customStyle.pdfFallback, { font: "STSongti-SC-Regular", fontFamily: "Songti SC" });
    assert.deepEqual(persistedEvent.customStyle.remarkMeta, { size: 10, color: "#444444" });
    assert.deepEqual(persistedEvent.customStyle.remarkDisplay, { phone: false });
    assert.equal(persistedEvent.customPdfFontName, "");
    assert.equal(await cache.getPdfFontBytes(1), null);
  });

  it("PDF 小字布局（地址左上缩放、电话右下竖排缩放、关系底中两行省略）与礼品合并/跨页拆分绘制", () => {
    const mono = { widthOfTextAtSize: (s, sz) => Array.from(s).length * sz };
    const makeRecorder = () => {
      const texts = [];
      const lines = [];
      const rects = [];
      return {
        texts,
        lines,
        rects,
        drawText: (text, opts) => texts.push({ text, ...opts }),
        drawLine: (opts) => lines.push(opts),
        drawRectangle: (opts) => rects.push(opts),
      };
    };

    // 地址左上角竖排（mixed：汉字正立、ASCII 数字字母顺时针旋转 90°）：超长自动缩小字号并在限宽内换列
    const addrPage = makeRecorder();
    drawCornerVerticalText(addrPage, "北京市朝阳区建国门外大街12号国贸大厦三期A座", mono, {
      xLeft: 10,
      yTop: 200,
      maxWidth: 16,
      maxHeight: 80,
      initialFontSize: 9,
      minFontSize: 3.5,
      color: "c",
    });
    assert.ok(addrPage.texts.length >= 2);
    assert.equal(addrPage.texts.map((t) => t.text).join(""), "北京市朝阳区建国门外大街12号国贸大厦三期A座");
    assert.ok(addrPage.texts.every((t) => t.x >= 10 && t.x < 26 && t.y <= 200 && t.size < 9 && t.size >= 3.5));
    const firstAddr = addrPage.texts[0];
    const secondAddr = addrPage.texts[1];
    assert.equal(firstAddr.rotate, undefined);
    assert.equal(firstAddr.x, secondAddr.x);
    assert.ok(firstAddr.y > secondAddr.y);
    const numRun = addrPage.texts.find((t) => t.text === "12");
    assert.ok(numRun, "地址中的连续数字应合并为单次顺时针旋转绘制");
    assert.deepEqual(numRun.rotate, { type: "degrees", angle: -90 });
    assert.ok(new Set(addrPage.texts.map((t) => Math.round(t.x))).size >= 2, "超长地址应在左上角向右换列");

    // 电话右下角竖排：整串顺时针旋转 90° 从上往下读，优先缩小保持单列并贴合右下角
    const phonePage = makeRecorder();
    drawCornerVerticalText(phonePage, "13800138000123456", mono, {
      xRight: 70,
      yBottom: 20,
      maxWidth: 16,
      maxHeight: 80,
      initialFontSize: 9,
      minFontSize: 3.5,
      letterSpacing: 0,
      preferSingleColumn: true,
      color: "c",
    });
    assert.equal(phonePage.texts.length, 1);
    assert.equal(phonePage.texts[0].text, "13800138000123456");
    assert.deepEqual(phonePage.texts[0].rotate, { type: "degrees", angle: -90 });
    assert.ok(phonePage.texts[0].size < 9 && phonePage.texts[0].size >= 3.5);
    assert.ok(phonePage.texts[0].x > 54 && phonePage.texts[0].x < 70);
    assert.ok(Math.abs(phonePage.texts[0].y - (20 + mono.widthOfTextAtSize("13800138000123456", phonePage.texts[0].size))) < 0.01);

    // 关系底部最多 2 行，超长以省略号截断
    const relPage = makeRecorder();
    const relH = drawClampedHorizontalText(relPage, "大学宿舍上下铺二十年老同学兼项目合伙人", mono, {
      x: 0,
      yBottom: 10,
      maxWidth: 40,
      initialFontSize: 8,
      minFontSize: 5,
      maxLines: 2,
      color: "c",
    });
    assert.ok(relH > 0);
    assert.equal(relPage.texts.length, 2);
    assert.ok(relPage.texts[1].text.endsWith("…"));

    // renderGiftsPages：第1条有礼品合并（跳过姓名行竖线），第2条跨页拆分（两页都绘制姓名，且次页不重复计入小计）
    const pages = [];
    const pdfDoc = {
      addPage: () => {
        const p = makeRecorder();
        p.getSize = () => ({ width: 841.89, height: 595.28 });
        pages.push(p);
        return p;
      },
    };
    const rows = [
      {
        name: "张三",
        amount: 200,
        type: "现金",
        amountText: "贰佰元整",
        remark: "礼品：茅台",
        remarkData: { gift: "茅台", address: "朝阳区", phone: "13800138000", relation: "老同学" },
      },
      {
        name: "李四",
        amount: 500,
        type: "现金",
        amountText: "伍佰元整",
        remark: "礼品：茶具",
        remarkData: { gift: "茶具" },
      },
    ];
    const processed = processPdfData(rows, 3);
    assert.equal(processed.mainContentTotalPages, 2);
    assert.equal(processed.remarks[1].position, "第1页第3人");

    const ctx = {
      pdfDoc,
      fonts: { mainFont: mono, giftLabelFont: mono, formalFont: mono, amountFont: mono, coverFont: mono, remarkMetaFont: mono },
      fallbackFonts: [mono],
      missingChars: new Set(),
      images: { bg: null },
      options: {
        itemsPerPage: 3,
        giftLabel: "贺礼",
        giftItemLabel: "礼品",
        letterSpacing: 2,
        remarkDisplay: { address: true, relation: true, phone: false },
      },
      pageSize: [841.89, 595.28],
      mainPageMargins: { top: 28, bottom: 35, left: 30, right: 30 },
      footerMargins: { left: 30, right: 30 },
      styles: {
        name: { fontSize: 16, color: "c" },
        label: { fontSize: 14, color: "c" },
        amount: { fontSize: 14, color: "c" },
        remarkMeta: { fontSize: 8, color: "c" },
        pageInfo: { fontSize: 10, baseColor: "c" },
      },
      colors: { red: "r", black: "b" },
    };
    renderGiftsPages(ctx, processed);
    assert.equal(pages.length, 2);

    const p1All = pages[0].texts.map((t) => t.text).join("");
    const p2All = pages[1].texts.map((t) => t.text).join("");
    // 第1页有张三、李四、朝阳区、老同学，但 phone 关闭后不出现电话
    assert.ok(p1All.includes("张") && p1All.includes("三"));
    assert.ok(p1All.includes("李") && p1All.includes("四"));
    assert.ok(p1All.includes("朝阳区"));
    assert.ok(p1All.includes("老同学"));
    assert.equal(p1All.includes("13800138000"), false);
    assert.ok(p1All.includes("本页小计: ¥700.00"));
    // 第1页首列地址因避让左上角花纹自动移至右上角竖排（“朝”“阳”同 x 且 y 递减）
    const chao = pages[0].texts.find((t) => t.text === "朝");
    const yang = pages[0].texts.find((t) => t.text === "阳");
    assert.ok(chao && yang && chao.x === yang.x && chao.y > yang.y);
    // 第2页跨页拆分后仍绘制李四与礼品“茶具”，且不重复计入金额
    assert.ok(p2All.includes("李") && p2All.includes("四"));
    assert.ok(p2All.includes("茶") && p2All.includes("具"));
    assert.ok(p2All.includes("本页小计: ¥0.00"));

    // 第1页第1条竖线（列0与列1之间，张三合并）止于 line2Y，第2条竖线通顶
    const vLines = pages[0].lines.filter((l) => l.start.x === l.end.x);
    assert.equal(vLines.length, 2);
    assert.ok(vLines[0].end.y < vLines[1].end.y);
  });

  it("ThemeApplier 仅按当前主题预加载一次资源，waitForPrintResources 等待 decode 与 fonts.ready", async () => {
    const prevDoc = globalThis.document;
    const prevImg = globalThis.Image;
    const prevRaf = globalThis.requestAnimationFrame;

    const loaded = [];
    let decoded = 0;
    let fontsResolved = false;
    globalThis.document = {
      body: { className: "" },
      fonts: {
        ready: new Promise((resolve) =>
          setTimeout(() => {
            fontsResolved = true;
            resolve();
          }, 10)
        ),
      },
    };
    globalThis.Image = class FakeImage {
      set src(val) {
        this._src = val;
        loaded.push(val);
        queueMicrotask(() => this.onload?.());
      }
      decode() {
        return new Promise((resolve) =>
          setTimeout(() => {
            decoded += 1;
            resolve();
          }, 5)
        );
      }
    };
    let rafCalls = 0;
    globalThis.requestAnimationFrame = (cb) => {
      rafCalls += 1;
      queueMicrotask(cb);
    };

    try {
      const applier = new ThemeApplier({ assetCache: {}, localFonts: { getFamilyMap: () => new Map() }, baseBodyClass: "base" });
      applier.applyTheme("theme-solemn");
      applier.applyTheme("theme-solemn"); // 重复切换同一主题不应重复请求
      assert.equal(loaded.length, 3);
      assert.ok(loaded.every((u) => u.includes("solemn")));

      await new Promise((resolve) => setTimeout(resolve, 15));
      assert.equal(decoded, 3);

      loaded.length = 0;
      decoded = 0;
      await waitForPrintResources(["./assets/page-bg-solemn.jpg", "./assets/page-bg-solemn.jpg", "./assets/cover-front-solemn.jpg"], 1000);
      assert.equal(loaded.length, 2); // 去重
      assert.equal(decoded, 2);
      assert.equal(fontsResolved, true);
      assert.equal(rafCalls, 2);
    } finally {
      globalThis.document = prevDoc;
      globalThis.Image = prevImg;
      globalThis.requestAnimationFrame = prevRaf;
    }
  });

  it("默认字体规则：PDF 姓名/金额默认马善政、标签思源宋体，自定义字体仅在显式选择时覆盖并同步副屏", async () => {
    const prevWin = globalThis.window;
    const prevFetch = globalThis.fetch;
    globalThis.window = { PDFLib: { rgb: (r, g, b) => ({ r, g, b }) } };
    try {
      const defaultPdf = new GiftRegistryPDF({});
      assert.equal(defaultPdf.options.mainFontUrl, ASSETS.fontMain);
      assert.equal(defaultPdf.options.amountFontUrl, ASSETS.fontMain);
      assert.equal(defaultPdf.options.giftLabelFontUrl, ASSETS.fontLabel);
      assert.equal(defaultPdf.options.formalFontUrl, ASSETS.fontFormal);

    // 验证样式配置标签与 CSS 声明
    const nameCfg = STYLE_FIELD_CONFIGS.find((c) => c.key === "name");
    const typeCfg = STYLE_FIELD_CONFIGS.find((c) => c.key === "type");
    const amountCfg = STYLE_FIELD_CONFIGS.find((c) => c.key === "amountChinese");
    assert.match(nameCfg.defaultFontLabel, /楷体.*马善政/);
    assert.match(amountCfg.defaultFontLabel, /楷体.*马善政/);
    assert.match(typeCfg.defaultFontLabel, /思源宋体/);

    const tokensCss = readFileSync(new URL("styles/tokens.css", ROOT), "utf8");
    const printCss = readFileSync(new URL("styles/print.css", ROOT), "utf8");
    assert.match(tokensCss, /@font-face\s*\{[^}]*font-family:\s*"Ma Shan Zheng"[^}]*font-weight:\s*400 700/s);
    assert.match(printCss, /--print-default-calligraphy-font:\s*"Ma Shan Zheng"/);
    assert.match(printCss, /\.name-cell \.name[\s\S]*?var\(--custom-name-font,\s*var\(--print-default-calligraphy-font\)\)/);
    assert.match(printCss, /\.amount-chinese[\s\S]*?var\(--custom-amount-chinese-font,\s*var\(--print-default-calligraphy-font\)\)/);
    assert.match(printCss, /\.gift-item-text[\s\S]*?var\(--custom-amount-chinese-font,\s*var\(--print-default-calligraphy-font\)\)/);

    // 验证 formatCssFontFamily 引号/反斜杠转义
    assert.equal(formatCssFontFamily('My "Font" \\1'), '"My \\"Font\\" \\\\1"');
    assert.equal(formatCssFontFamily("   "), null);

    // 验证 waitForPrintResources 主动触发 document.fonts.load（去重且容忍失败）
    const prevDoc = globalThis.document;
    const prevRaf = globalThis.requestAnimationFrame;
    const loadedFonts = [];
    globalThis.document = {
      fonts: {
        load: (spec) => {
          loadedFonts.push(spec);
          return spec.includes("Missing") ? Promise.reject(new Error("404")) : Promise.resolve([]);
        },
        ready: Promise.resolve(),
      },
    };
    globalThis.requestAnimationFrame = (cb) => queueMicrotask(cb);
    try {
      await waitForPrintResources([], 1000, [
        '400 24px "Ma Shan Zheng"',
        '400 24px "Ma Shan Zheng"',
        '900 24px "Missing"',
      ]);
      assert.deepEqual(loadedFonts, ['400 24px "Ma Shan Zheng"', '900 24px "Missing"']);
    } finally {
      globalThis.document = prevDoc;
      globalThis.requestAnimationFrame = prevRaf;
    }

    // 验证 GuestSyncService 订阅样式变更与进入事项并同步/清空 customFonts
    const store = createAppStore();
    const bus = new EventBus();
    const sent = [];
    const channel = { onReady: () => {}, sendUpdate: (payload) => sent.push(payload) };
    const localFonts = { getFamilyMap: () => new Map([["FangSong-Regular", "FangSong"]]) };
    new GuestSyncService({ store, bus, channel, localFonts });

    store.setState({
      currentEvent: {
        id: 1,
        name: "测试",
        theme: "theme-festive",
        customStyle: { name: { font: "FangSong-Regular", fontFamily: "FangSong" }, type: { font: "SimSun", fontFamily: "SimSun" } },
      },
      allGifts: [],
      currentPage: 1,
    });
    bus.emit(APP_EVENTS.EVENT_ENTERED, {});
    assert.equal(sent.length, 1);
    assert.deepEqual(sent[0].customFonts, { name: "FangSong", type: "SimSun", amountChinese: null });

    store.setState({
      currentEvent: { id: 1, name: "测试", theme: "theme-festive", customStyle: {} },
    });
    bus.emit(APP_EVENTS.EVENT_STYLE_CHANGED, {});
    assert.equal(sent.length, 2);
    assert.deepEqual(sent[1].customFonts, { name: null, type: null, amountChinese: null });

      // 验证 GiftRegistryPDF.generate 默认姓名与大写金额均走 ASSETS.fontMain（仅嵌入一次），仅自定义 name 时金额仍走 ASSETS.fontMain
      const makeMockPdfEnv = () => {
        const drawn = [];
        const embedded = [];
        globalThis.window = {
          fontkit: {},
          PDFLib: {
            rgb: (r, g, b) => ({ r, g, b }),
            degrees: (angle) => ({ angle }),
            PDFDocument: {
              create: async () => ({
                registerFontkit: () => {},
                embedFont: async (bytes) => {
                  const tag = new TextDecoder().decode(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
                  embedded.push(tag);
                  return {
                    tag,
                    encodeText: (c) => [c.codePointAt(0)],
                    widthOfTextAtSize: (t, s) => Array.from(t).length * s * 0.55,
                    heightAtSize: (s) => s,
                  };
                },
                addPage: () => ({
                  getSize: () => ({ width: 841.89, height: 595.28 }),
                  drawText: (text, opts) => drawn.push({ text, fontTag: opts.font?.tag }),
                  drawLine: () => {},
                  drawRectangle: () => {},
                  drawImage: () => {},
                }),
                save: async () => new Uint8Array([1]),
              }),
            },
          },
        };
        return { drawn, embedded };
      };
      globalThis.fetch = async (url) => ({ ok: true, arrayBuffer: async () => new TextEncoder().encode(url).buffer });
      const sampleRows = [{ name: "张", amount: 100, amountText: "壹", abolished: false, remarkData: {} }];
      const mockUrls = {
        mainFontUrl: "mock://main.ttf",
        giftLabelFontUrl: "mock://label.ttf",
        formalFontUrl: "mock://formal.ttf",
      };

      const envDefault = makeMockPdfEnv();
      await new GiftRegistryPDF({
        ...mockUrls,
        printCover: false,
        printEndPage: false,
        printAppendix: false,
        printSummary: false,
        backgroundImage: null,
      }).generate(sampleRows);
      assert.equal(envDefault.drawn.find((d) => d.text === "张")?.fontTag, mockUrls.mainFontUrl);
      assert.equal(envDefault.drawn.find((d) => d.text === "壹")?.fontTag, mockUrls.mainFontUrl);
      assert.equal(envDefault.drawn.find((d) => d.text === "贺")?.fontTag, mockUrls.giftLabelFontUrl);
      assert.equal(envDefault.drawn.find((d) => d.text === "¥100")?.fontTag, mockUrls.formalFontUrl);
      assert.equal(envDefault.embedded.filter((t) => t === mockUrls.mainFontUrl).length, 1);

      const envCustom = makeMockPdfEnv();
      await new GiftRegistryPDF({
        ...mockUrls,
        printCover: false,
        printEndPage: false,
        printAppendix: false,
        printSummary: false,
        backgroundImage: null,
        customFontBytes: { name: new TextEncoder().encode("CUSTOM_NAME_FONT") },
      }).generate(sampleRows);
      assert.equal(envCustom.drawn.find((d) => d.text === "张")?.fontTag, "CUSTOM_NAME_FONT");
      assert.equal(envCustom.drawn.find((d) => d.text === "壹")?.fontTag, mockUrls.mainFontUrl);
    } finally {
      globalThis.fetch = prevFetch;
      globalThis.window = prevWin;
    }
  });

  it("四角花纹避让：首列地址移至右上、电话移至左下，窄列附加顶部避让，底角小写金额向内对齐并上移", () => {
    // 屏幕态不避让
    assert.deepEqual(
      resolveCornerMetaPlacement({ startCol: 0, itemsPerPage: 12, hasAddress: true, avoidCorners: false }),
      { addressSide: "left", phoneSide: "right", addressTopRatio: 0, phoneTopRatio: 0 }
    );

    // 12 列打印/PDF 态
    const col0Both = resolveCornerMetaPlacement({ startCol: 0, itemsPerPage: 12, hasAddress: true, avoidCorners: true });
    assert.equal(col0Both.addressSide, "right");
    assert.equal(col0Both.phoneSide, "left");
    assert.ok(col0Both.addressTopRatio <= 0.025);
    assert.ok(col0Both.phoneTopRatio > 0.08);

    const col0PhoneOnly = resolveCornerMetaPlacement({ startCol: 0, itemsPerPage: 12, hasAddress: false, avoidCorners: true });
    assert.equal(col0PhoneOnly.phoneSide, "right");
    assert.ok(col0PhoneOnly.phoneTopRatio <= 0.025);

    const colMid = resolveCornerMetaPlacement({ startCol: 5, itemsPerPage: 12, hasAddress: true, avoidCorners: true });
    assert.deepEqual(colMid, { addressSide: "left", phoneSide: "right", addressTopRatio: 0, phoneTopRatio: 0 });

    const colLast = resolveCornerMetaPlacement({ startCol: 11, itemsPerPage: 12, hasAddress: true, avoidCorners: true });
    assert.equal(colLast.addressSide, "left");
    assert.equal(colLast.phoneSide, "right");
    assert.ok(colLast.addressTopRatio <= 0.025);
    assert.ok(colLast.phoneTopRatio > 0.08);

    // 20 列窄列：首列/次列/末列地址顶部避让花纹尾端
    assert.ok(resolveCornerMetaPlacement({ startCol: 0, itemsPerPage: 20, hasAddress: true, avoidCorners: true }).addressTopRatio > 0);
    assert.ok(resolveCornerMetaPlacement({ startCol: 1, itemsPerPage: 20, hasAddress: true, avoidCorners: true }).addressTopRatio > 0);
    assert.ok(resolveCornerMetaPlacement({ startCol: 19, itemsPerPage: 20, hasAddress: true, avoidCorners: true }).addressTopRatio > 0);

    // 底角小写金额对齐与上移
    const numLeft = resolveBottomNumericPlacement({ colIndex: 0, itemsPerPage: 12 });
    const numMid = resolveBottomNumericPlacement({ colIndex: 5, itemsPerPage: 12 });
    const numRight = resolveBottomNumericPlacement({ colIndex: 11, itemsPerPage: 12 });
    assert.equal(numLeft.align, "right");
    assert.ok(numLeft.liftRatio > 0);
    assert.equal(numMid.align, "center");
    assert.equal(numMid.liftRatio, 0);
    assert.equal(numRight.align, "left");
    assert.ok(numRight.liftRatio > 0);

    // 真实 renderGiftsPages 坐标验证（12 列，第 0/1/11 列均含地址与电话）
    const makeFont = () => ({
      encodeText: (c) => [c.codePointAt(0)],
      widthOfTextAtSize: (t, s) => Array.from(t).length * s * 0.55,
      heightAtSize: (s) => s,
    });
    const font = makeFont();
    const prevWin = globalThis.window;
    globalThis.window = { PDFLib: { degrees: (angle) => ({ angle }) } };
    try {
    const pages = [];
    const pdfDoc = {
      addPage: () => {
        const p = {
          texts: [],
          lines: [],
          getSize: () => ({ width: 841.89, height: 595.28 }),
          drawText: (text, opts) => p.texts.push({ text, ...opts }),
          drawLine: () => {},
          drawRectangle: () => {},
          drawImage: () => {},
        };
        pages.push(p);
        return p;
      },
    };
    const rows = Array.from({ length: 12 }, (_, idx) => ({
      name: `宾${idx}`,
      amount: 100 + idx,
      amountText: "壹佰元整",
      abolished: false,
      remarkData:
        idx === 0
          ? { address: "甲街", phone: "111" }
          : idx === 1
            ? { address: "乙街", phone: "222" }
            : idx === 11
              ? { address: "丙街", phone: "333" }
              : {},
    }));
    const processed = processPdfData(rows, { itemsPerPage: 12 });
    const pageSize = [841.89, 595.28];
    const margin = { top: 28, bottom: 35, left: 30, right: 30 };
    const colWidth = (pageSize[0] - 60) / 12;
    renderGiftsPages(
      {
        pdfDoc,
        fonts: { mainFont: font, giftLabelFont: font, formalFont: font, amountFont: font, remarkMetaFont: font },
        images: {},
        options: { itemsPerPage: 12, giftLabel: "贺礼", giftItemLabel: "礼品", letterSpacing: 4, showPageNumber: false },
        pageSize,
        mainPageMargins: margin,
        footerMargins: { left: 30, right: 30, bottom: 15 },
        styles: {
          name: { fontSize: 22, color: {} },
          label: { fontSize: 18, color: {} },
          amount: { fontSize: 20, color: {} },
          remarkMeta: { fontSize: 9, color: {} },
          pageInfo: { themeColor: {}, baseColor: {} },
        },
        colors: { black: {}, red: {}, gray: {} },
      },
      processed
    );

    const texts = pages[0].texts;
    const colCenter = (c) => margin.left + (c + 0.5) * colWidth;

    // 首列：甲（地址）移至右半侧，111（电话）移至左半侧
    const jia = texts.find((t) => t.text === "甲");
    const p1 = texts.find((t) => t.text === "111");
    assert.ok(jia && jia.x > colCenter(0));
    assert.ok(p1 && p1.x < colCenter(0));

    // 第 1 列：乙（地址）保持左半侧，222（电话）保持右半侧
    const yi = texts.find((t) => t.text === "乙");
    const p2 = texts.find((t) => t.text === "222");
    assert.ok(yi && yi.x < colCenter(1));
    assert.ok(p2 && p2.x > colCenter(1));

    // 末列：丙（地址）保持左半侧，333（电话）保持右半侧
    const bing = texts.find((t) => t.text === "丙");
    const p3 = texts.find((t) => t.text === "333");
    assert.ok(bing && bing.x < colCenter(11));
    assert.ok(p3 && p3.x > colCenter(11));

    // 底部小写金额：col 0 右移且上移，col 11 左移且上移
    const amt0 = texts.find((t) => t.text === "¥100");
    const amt1 = texts.find((t) => t.text === "¥101");
    const amt11 = texts.find((t) => t.text === "¥111");
    assert.ok(amt0 && amt1 && amt11);
    assert.ok(amt0.x - (margin.left + 0 * colWidth) > amt1.x - (margin.left + 1 * colWidth));
    assert.ok(amt11.x - (margin.left + 11 * colWidth) < amt1.x - (margin.left + 1 * colWidth));
    assert.ok(amt0.y > amt1.y);
    assert.ok(amt11.y > amt1.y);
    } finally {
      globalThis.window = prevWin;
    }
  });
});

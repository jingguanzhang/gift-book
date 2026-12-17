import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, it } from "node:test";
import { ASSETS, CONFIG } from "../src/config/constants.js";
import { getTheme, THEMES } from "../src/config/themes.js";
import { createAppStore } from "../src/core/store.js";
import { EventAssetCache } from "../src/infra/imageCache.js";
import { waitForPrintResources } from "../src/services/export/browserPrintExporter.js";
import { GiftRegistryPDF } from "../src/services/export/pdf/generator.js";
import { hasFontGlyph, resolveCharFont, splitFontRuns, wrapPdfText } from "../src/services/export/pdf/textLayout.js";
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
  });

  it("SourceHanSerifCN-Heavy-LabelSubset.ttf 包含礼/贺/金/奠及常用红白事标签字形并保留兼容码位", () => {
    const fontkit = require("../vendor/fontkit.umd.min.js");
    const font = fontkit.create(readFileSync(new URL(ASSETS.fontLabel, ROOT)));
    assert.equal(font.familyName, "Source Han Serif CN Heavy");
    assert.equal(font.postscriptName, "SourceHanSerifCN-Heavy");
    assert.equal(font.unitsPerEm, 2048);
    assert.equal(font["OS/2"]?.usWeightClass, 900);
    for (const ch of "礼贺金奠仪挽吊唁囍禮簿丧赙喜寿随赠敬") {
      assert.equal(font.hasGlyphForCodePoint(ch.codePointAt(0)), true, `标签字体缺少字符: ${ch}`);
    }
    assert.equal(font.hasGlyphForCodePoint(0x2fa6), true);
    assert.equal(font.hasGlyphForCodePoint(0xf90a), true);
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

  it("GiftRegistryPDF 端到端生成白事 PDF：焜自动回退不报错、仅缺失的繁体字被记录、边距避开四角花纹", async () => {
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

      // 四角花纹在 A4 横版中距左右约 83pt，表格边距须 >= 88pt
      assert.ok(gen.mainPageMargins.left >= 88);
      assert.ok(gen.mainPageMargins.right >= 88);
      assert.ok(gen.appendixMargins.left >= 88);

      const bytes = await gen.generate([
        { name: "张焜", amount: 500, type: "现金", remark: "老同学，送了花圈", amountText: "伍佰元整" },
        { name: "林東軍", amount: 1000, type: "微信", remark: null, amountText: "壹仟元整" },
      ]);
      assert.ok(bytes instanceof Uint8Array && bytes.length > 10000);
      const parsed = await PDFLib.PDFDocument.load(bytes);
      assert.equal(parsed.getPageCount(), 5);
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

  it("无 CacheStorage 时自定义 PDF 字体可回退保存在内存并校验扩展名与大小", async () => {
    const cache = new EventAssetCache();
    const fakeFile = { name: "custom.ttf", size: 4, type: "font/ttf", arrayBuffer: async () => new Uint8Array([0, 1, 0, 0]).buffer };
    const saveRes = await cache.savePdfFont(1, fakeFile);
    assert.equal(saveRes.ok, true);
    assert.equal(saveRes.persisted, false);
    assert.deepEqual(await cache.getPdfFontBytes(1), new Uint8Array([0, 1, 0, 0]));

    const tooBig = await cache.savePdfFont(1, { name: "big.ttf", size: CONFIG.MAX_FONT_SIZE + 1 });
    assert.equal(tooBig.ok, false);

    await cache.deletePdfFont(1);
    assert.equal(await cache.getPdfFontBytes(1), null);

    const store = createAppStore();
    store.setState({ currentEvent: { id: 1, theme: "theme-festive" } });
    const styleSvc = new StyleService({
      store,
      bus: { emit() {} },
      assetCache: cache,
      localFonts: { getFamilyMap: () => new Map() },
      eventService: { persistCurrentEvent: async () => {} },
      giftService: { reconcilePageAfterResize() {} },
    });
    const badExt = await styleSvc.saveStyleSettings({
      bgFile: null,
      bgRemoved: false,
      coverFile: null,
      coverRemoved: false,
      coverCustom: false,
      fontFile: { name: "bad.woff2", size: 10 },
      fontRemoved: false,
      printOptions: {},
      styleValues: {},
      itemsPerPage: 12,
    });
    assert.equal(badExt.ok, false);
    assert.match(badExt.error, /\.ttf|\.otf/);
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
});

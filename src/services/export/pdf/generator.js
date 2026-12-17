import { ASSETS, CONFIG } from "../../../config/constants.js";
import {
  processPdfData,
  renderBackCoverPage,
  renderCoverPage,
  renderGiftsPages,
  renderRemarkAppendix,
  renderSummaryAppendix,
} from "./pageRenderers.js";
import { buildPdfStyles } from "./styleResolver.js";

/** 静态 URL 字节级缓存（跨分批导出复用，避免重复拉取大字体文件） */
const staticBytesCache = new Map();

async function fetchBytes(url) {
  if (!url) return null;
  const isCacheable = !url.startsWith("blob:");
  if (isCacheable && staticBytesCache.has(url)) {
    return staticBytesCache.get(url);
  }
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`加载 PDF 资源失败 (${response.status}): ${url}`);
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (isCacheable) staticBytesCache.set(url, bytes);
  return bytes;
}

async function embedImageSafe(pdfDoc, bytes) {
  if (!bytes) return null;
  try {
    return await pdfDoc.embedJpg(bytes).catch(() => pdfDoc.embedPng(bytes));
  } catch (error) {
    console.error("[PDF] 嵌入图片失败:", error);
    return null;
  }
}

/**
 * 电子礼簿 PDF 生成器（A4 横版，基于 pdf-lib + fontkit）
 */
export class GiftRegistryPDF {
  /**
   * @param {object} options
   */
  constructor(options = {}) {
    const defaults = {
      letterSpacing: 4,
      title: "礼金簿",
      giftLabel: "贺礼",
      giftItemLabel: "礼品",
      remarkDisplay: { address: true, relation: true, phone: true },
      mainFontUrl: ASSETS.fontMain,
      giftLabelFontUrl: ASSETS.fontLabel,
      formalFontUrl: ASSETS.fontFormal,
      itemsPerPage: CONFIG.ITEMS_PER_PAGE,
    };

    this.options = { ...defaults, ...options };
    this.options.amountFontUrl = this.options.amountFontUrl || this.options.formalFontUrl;
    this.options.coverFontUrl = this.options.coverFontUrl || this.options.formalFontUrl;

    this.pdfLib = window.PDFLib;
    this.fontkit = window.fontkit;
    this.pageSize = [841.89, 595.28]; // A4 横向
    this.mainPageMargins = { top: 28, bottom: 35, left: 30, right: 30 };
    this.appendixMargins = { top: 70, bottom: 45, left: 60, right: 60 };
    this.footerMargins = { left: 30, right: 30 };
    /** @type {string[]} 最近一次生成过程中在所有字体中均缺失的字符 */
    this.lastMissingChars = [];

    const { styles, colors } = buildPdfStyles(this.options.giftBookStyles, this.pdfLib);
    this.styles = styles;
    this.colors = colors;
  }

  /**
   * @param {Array<object>} data
   * @returns {Promise<Uint8Array>}
   */
  async generate(data) {
    if (!Array.isArray(data) || data.length === 0) {
      throw new Error("数据必须是一个非空数组。");
    }

    const processed = processPdfData(data, this.options.itemsPerPage);
    if (processed.validData.length === 0) {
      throw new Error("当前批次没有有效的礼金记录。");
    }

    const { PDFDocument } = this.pdfLib;
    const pdfDoc = await PDFDocument.create();
    pdfDoc.registerFontkit(this.fontkit);

    // 按 URL 去重加载并嵌入字体，避免同一字体重复嵌入
    const embeddedFontsByKey = new Map();
    const resolveFont = async (url, rawBytes) => {
      if (rawBytes) {
        if (!embeddedFontsByKey.has(rawBytes)) {
          embeddedFontsByKey.set(rawBytes, await pdfDoc.embedFont(rawBytes, { subset: true }));
        }
        return embeddedFontsByKey.get(rawBytes);
      }
      if (!url) return null;
      if (!embeddedFontsByKey.has(url)) {
        const bytes = await fetchBytes(url);
        embeddedFontsByKey.set(url, bytes ? await pdfDoc.embedFont(bytes, { subset: true }) : null);
      }
      return embeddedFontsByKey.get(url);
    };

    const customBytes = this.options.customFontBytes || {};
    const mainFont = await resolveFont(this.options.mainFontUrl, customBytes.name);
    const giftLabelFont = (await resolveFont(this.options.giftLabelFontUrl, customBytes.label)) || mainFont;
    const formalFont = (await resolveFont(this.options.formalFontUrl, customBytes.pageInfo)) || mainFont;
    const amountFont = (await resolveFont(this.options.amountFontUrl, customBytes.amount)) || formalFont;
    const coverFont = (await resolveFont(this.options.coverFontUrl, customBytes.cover)) || formalFont;
    const remarkMetaFont = (await resolveFont(null, customBytes.remarkMeta)) || formalFont;

    let uploadedFallbackFont = null;
    if (this.options.fallbackFontBytes) {
      try {
        uploadedFallbackFont = await resolveFont(null, this.options.fallbackFontBytes);
      } catch (error) {
        console.warn("[PDF] 嵌入自定义兜底字体失败，已忽略:", error);
      }
    }

    const fallbackFonts = [...new Set([uploadedFallbackFont, formalFont, remarkMetaFont, amountFont, mainFont, giftLabelFont].filter(Boolean))];
    const missingChars = new Set();

    const [bgBytes, coverBytes, backCoverBytes] = await Promise.all([
      fetchBytes(this.options.backgroundImage),
      this.options.printCover ? fetchBytes(this.options.coverImage) : Promise.resolve(null),
      this.options.printEndPage !== false ? fetchBytes(this.options.backCoverImage) : Promise.resolve(null),
    ]);

    const [bg, cover, backCover] = await Promise.all([
      embedImageSafe(pdfDoc, bgBytes),
      embedImageSafe(pdfDoc, coverBytes),
      embedImageSafe(pdfDoc, backCoverBytes),
    ]);

    const ctx = {
      pdfDoc,
      fonts: { mainFont, giftLabelFont, formalFont, amountFont, coverFont, remarkMetaFont },
      fallbackFonts,
      missingChars,
      images: { bg, cover, backCover },
      options: this.options,
      pageSize: this.pageSize,
      mainPageMargins: this.mainPageMargins,
      appendixMargins: this.appendixMargins,
      footerMargins: this.footerMargins,
      styles: this.styles,
      colors: this.colors,
    };

    renderCoverPage(ctx);
    renderGiftsPages(ctx, processed);
    renderRemarkAppendix(ctx, processed);
    renderSummaryAppendix(ctx, processed);
    renderBackCoverPage(ctx);

    this.lastMissingChars = Array.from(missingChars);
    return pdfDoc.save();
  }
}

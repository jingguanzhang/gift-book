import { getTheme } from "../config/themes.js";

/** 样式设置界面各字段元数据 */
export const STYLE_FIELD_CONFIGS = Object.freeze([
  { key: "name", label: "礼簿页姓名", kind: "std", cssPrefix: "name" },
  { key: "type", label: "礼簿页标签 (礼金/贺礼)", kind: "std", cssPrefix: "type" },
  { key: "amountChinese", label: "礼簿页（大写金额）", kind: "std", cssPrefix: "amount-chinese" },
  { key: "coverText", label: "封面页标题", kind: "std", cssPrefix: "cover-text" },
  { key: "remarkMeta", label: "小字样式 (地址/关系/电话)", kind: "std", cssPrefix: "remark-meta" },
  { key: "pageInfo", label: "基础样式", kind: "page-info", cssPrefix: "page-info" },
]);

/** 姓名格备注小字默认显示开关 */
export const DEFAULT_REMARK_DISPLAY = Object.freeze({
  address: true,
  relation: true,
  phone: true,
});

/**
 * 解析姓名格备注小字显示开关（默认全部显示）
 * @param {object} [customStyle]
 */
export function resolveRemarkDisplay(customStyle = {}) {
  const raw = customStyle?.remarkDisplay || {};
  return {
    address: raw.address !== false,
    relation: raw.relation !== false,
    phone: raw.phone !== false,
  };
}

/**
 * 获取某主题在样式设置弹窗中的默认值
 * @param {string} [themeId]
 */
export function getStyleDefaults(themeId) {
  return getTheme(themeId).styleDefaults;
}

/**
 * 解析 PDF-LIB 所需样式配置（自定义优先，否则回退主题 PDF 默认值）
 * @param {string} [themeId]
 * @param {object} [customStyle]
 */
export function resolvePdfStyles(themeId, customStyle = {}) {
  const defaults = getTheme(themeId).pdfDefaults;
  const pickSize = (val, fallback) => (Number(val) > 0 ? Number(val) : fallback);
  const pickColor = (val, fallback) => (typeof val === "string" && val.trim() ? val.trim() : fallback);

  return {
    name: {
      fontSize: pickSize(customStyle.name?.size, defaults.name.fontSize),
      color: pickColor(customStyle.name?.color, defaults.name.color),
    },
    label: {
      fontSize: pickSize(customStyle.type?.size, defaults.label.fontSize),
      color: pickColor(customStyle.type?.color, defaults.label.color),
    },
    amount: {
      fontSize: pickSize(customStyle.amountChinese?.size, defaults.amount.fontSize),
      color: pickColor(customStyle.amountChinese?.color, defaults.amount.color),
    },
    coverText: {
      fontSize: pickSize(customStyle.coverText?.size, defaults.coverText.fontSize),
      color: pickColor(customStyle.coverText?.color, defaults.coverText.color),
    },
    remarkMeta: {
      fontSize: pickSize(customStyle.remarkMeta?.size, defaults.remarkMeta.fontSize),
      color: pickColor(customStyle.remarkMeta?.color, defaults.remarkMeta.color),
    },
    pageInfo: {
      fontSize: defaults.pageInfo.fontSize,
      themeColor: pickColor(customStyle.pageInfo?.themeColor, defaults.pageInfo.themeColor),
      baseColor: pickColor(customStyle.pageInfo?.baseColor, defaults.pageInfo.baseColor),
    },
  };
}

/**
 * 提取各字段自定义字体 postscriptName
 * @param {object} [customStyle]
 */
export function extractCustomFontNames(customStyle = {}) {
  const pick = (val) => (typeof val === "string" && val.trim() ? val.trim() : null);
  return {
    name: pick(customStyle.name?.font),
    label: pick(customStyle.type?.font),
    amount: pick(customStyle.amountChinese?.font),
    cover: pick(customStyle.coverText?.font),
    remarkMeta: pick(customStyle.remarkMeta?.font),
    pageInfo: pick(customStyle.pageInfo?.font),
    fallback: pick(customStyle.pdfFallback?.font),
  };
}

/**
 * 将表单输入与默认值做 diff，仅保存与默认不同的项（不再保存全量 localFonts）
 * 仅为已选中的字体额外记录 fontFamily，确保刷新后 CSS 立即可用
 * @param {string} themeId
 * @param {Record<string, any>} rawValues
 * @param {Map<string, string>} [fontFamilyMap] postscriptName -> family
 */
export function buildCustomStyleDiff(themeId, rawValues, fontFamilyMap = new Map()) {
  const defaults = getStyleDefaults(themeId);
  const nextStyle = {};

  for (const { key, kind } of STYLE_FIELD_CONFIGS) {
    const input = rawValues[key] || {};
    const def = defaults[key];
    const cfg = {};

    const font = typeof input.font === "string" ? input.font.trim() : "";
    if (font) {
      cfg.font = font;
      const family = fontFamilyMap.get(font) || input.fontFamily;
      if (family) cfg.fontFamily = family;
    }

    if (kind === "page-info") {
      const themeColor = typeof input.themeColor === "string" ? input.themeColor.trim().toLowerCase() : "";
      const baseColor = typeof input.baseColor === "string" ? input.baseColor.trim().toLowerCase() : "";
      if (themeColor && themeColor !== def.themeColor.toLowerCase()) cfg.themeColor = themeColor;
      if (baseColor && baseColor !== def.baseColor.toLowerCase()) cfg.baseColor = baseColor;
    } else {
      const parsedSize = input.size !== "" && input.size !== null && input.size !== undefined ? parseInt(input.size, 10) : null;
      const size = Number.isFinite(parsedSize) && parsedSize > 0 ? parsedSize : null;
      const color = typeof input.color === "string" ? input.color.trim().toLowerCase() : "";
      if (size !== null && size !== def.size) cfg.size = size;
      if (color && color !== def.color.toLowerCase()) cfg.color = color;
    }

    if (Object.keys(cfg).length > 0) {
      nextStyle[key] = cfg;
    }
  }

  const fallbackFont = typeof rawValues?.pdfFallback?.font === "string" ? rawValues.pdfFallback.font.trim() : "";
  if (fallbackFont) {
    const fallbackCfg = { font: fallbackFont };
    const family = fontFamilyMap.get(fallbackFont) || rawValues.pdfFallback?.fontFamily;
    if (family) fallbackCfg.fontFamily = family;
    nextStyle.pdfFallback = fallbackCfg;
  }

  if (rawValues?.remarkDisplay && typeof rawValues.remarkDisplay === "object") {
    const hidden = {};
    for (const key of Object.keys(DEFAULT_REMARK_DISPLAY)) {
      if (rawValues.remarkDisplay[key] === false) {
        hidden[key] = false;
      }
    }
    if (Object.keys(hidden).length > 0) {
      nextStyle.remarkDisplay = hidden;
    }
  }

  return nextStyle;
}

/**
 * 解析某个字段应应用的 CSS font-family（兼容新版 fontFamily 字段与旧版 customStyle.localFonts）
 * @param {object} [customStyle]
 * @param {string} fieldKey
 * @param {Map<string, string>} [runtimeFamilyMap]
 */
export function resolveFieldFontFamily(customStyle, fieldKey, runtimeFamilyMap = new Map()) {
  const cfg = customStyle?.[fieldKey];
  if (!cfg?.font) return null;
  if (cfg.fontFamily) return cfg.fontFamily;
  if (runtimeFamilyMap.has(cfg.font)) return runtimeFamilyMap.get(cfg.font);
  if (Array.isArray(customStyle?.localFonts)) {
    const found = customStyle.localFonts.find((f) => f.postscriptName === cfg.font);
    if (found?.family) return found.family;
  }
  return null;
}

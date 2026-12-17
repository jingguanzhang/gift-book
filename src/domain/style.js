import { getTheme } from "../config/themes.js";

/** 样式设置界面各字段元数据 */
export const STYLE_FIELD_CONFIGS = Object.freeze([
  { key: "name", label: "礼簿页姓名", kind: "std", cssPrefix: "name", defaultFontLabel: "默认（屏幕楷体 / PDF马善政）" },
  { key: "type", label: "礼簿页标签 (礼金/贺礼)", kind: "std", cssPrefix: "type", defaultFontLabel: "默认（思源宋体）" },
  { key: "amountChinese", label: "礼簿页（大写金额）", kind: "std", cssPrefix: "amount-chinese", defaultFontLabel: "默认（屏幕楷体 / PDF马善政）" },
  { key: "coverText", label: "封面页标题", kind: "std", cssPrefix: "cover-text", defaultFontLabel: "系统默认字体" },
  { key: "remarkMeta", label: "小字样式 (地址/关系/电话)", kind: "std", cssPrefix: "remark-meta", defaultFontLabel: "系统默认字体" },
  { key: "pageInfo", label: "基础样式", kind: "page-info", cssPrefix: "page-info", defaultFontLabel: "系统默认字体" },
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

/**
 * 将字体族名称安全格式化为 CSS font-family 单项值
 * @param {string|null|undefined} family
 * @returns {string|null}
 */
export function formatCssFontFamily(family) {
  const trimmed = typeof family === "string" ? family.trim() : "";
  if (!trimmed) return null;
  return `"${trimmed.replace(/["\\]/g, "\\$&")}"`;
}

/**
 * 估算内置礼簿背景四角花纹在距外框边缘 distRatio（占页面宽度比例）处的纵向侵入深度（占页面高度比例）
 * 实测 1754x1240 背景图四角花纹均为约 51.4pt × 51.4pt 的三角卷草（占 A4 横版宽 6.1%、高 8.6%）
 * @param {number} distFromOuterEdgeRatio
 */
export function getCornerOrnamentDepthRatio(distFromOuterEdgeRatio) {
  if (distFromOuterEdgeRatio <= 0.015) return 0.098; // ~0..12.6pt -> 实测最大 55.3pt + 3pt 余量
  if (distFromOuterEdgeRatio <= 0.041) return 0.070; // ~12.6..34.5pt -> 实测最大 38.4pt + 3pt 余量
  if (distFromOuterEdgeRatio <= 0.050) return 0.045; // ~34.5..42.1pt -> 实测最大 23.6pt + 3pt 余量
  if (distFromOuterEdgeRatio <= 0.067) return 0.024; // ~42.1..56.4pt -> 实测最大 11.1pt + 3pt 余量
  return 0;
}

const DEFAULT_EDGE_INSET_RATIO = 3 / 841.89;
const DEFAULT_META_COL_WIDTH_RATIO = 9 / 841.89;

/**
 * 计算单个姓名格内地址/电话小字的摆放角落与顶部避让比例（仅打印/PDF 态启用，避开四角花纹）
 * - 默认：地址左上角（left），电话右下角（right）
 * - 触及左边缘（startCol === 0）：地址自动移至右上角（right）；若同时存在电话，电话自动移至左下角（left）保持对角不重叠
 * - 触及右边缘（startCol + span === itemsPerPage）：地址保持左上角、电话保持右下角，并按需附加顶部避让深度
 * - 列较窄（如每页 16~20 列）时，通过 topOffsetRatio 避开延伸进来的花纹尾端
 * @param {{
 *   startCol: number,
 *   span?: number,
 *   itemsPerPage: number,
 *   hasAddress?: boolean,
 *   avoidCorners?: boolean,
 *   tableWidthRatio?: number,
 * }} options
 */
export function resolveCornerMetaPlacement({
  startCol,
  span = 1,
  itemsPerPage,
  hasAddress = false,
  avoidCorners = false,
  tableWidthRatio = (841.89 - 60) / 841.89,
}) {
  if (!avoidCorners || !Number.isFinite(startCol) || !Number.isFinite(itemsPerPage) || itemsPerPage <= 0) {
    return { addressSide: "left", phoneSide: "right", addressTopRatio: 0, phoneTopRatio: 0 };
  }

  const endCol = startCol + span;
  const isLeftEdge = startCol === 0;
  const isRightEdge = endCol >= itemsPerPage;
  const colWidthRatio = tableWidthRatio / itemsPerPage;
  const leftDist = startCol * colWidthRatio + DEFAULT_EDGE_INSET_RATIO;
  const rightDist = (itemsPerPage - endCol) * colWidthRatio + DEFAULT_EDGE_INSET_RATIO;

  const addressSide = isLeftEdge && !isRightEdge ? "right" : "left";
  const phoneSide = addressSide === "right" && hasAddress ? "left" : "right";

  // 计算所选边小字条带（宽约 9pt）距离最近页面左右外框边缘的最小距离，用于查询对应花纹侵入高度
  const addrDist = Math.min(
    addressSide === "left" ? leftDist : endCol * colWidthRatio - DEFAULT_EDGE_INSET_RATIO - DEFAULT_META_COL_WIDTH_RATIO,
    addressSide === "right" ? rightDist : (itemsPerPage - startCol) * colWidthRatio - DEFAULT_EDGE_INSET_RATIO - DEFAULT_META_COL_WIDTH_RATIO
  );
  const phoneDist = Math.min(
    phoneSide === "left" ? leftDist : endCol * colWidthRatio - DEFAULT_EDGE_INSET_RATIO - DEFAULT_META_COL_WIDTH_RATIO,
    phoneSide === "right" ? rightDist : (itemsPerPage - startCol) * colWidthRatio - DEFAULT_EDGE_INSET_RATIO - DEFAULT_META_COL_WIDTH_RATIO
  );

  return {
    addressSide,
    phoneSide,
    addressTopRatio: getCornerOrnamentDepthRatio(addrDist),
    phoneTopRatio: getCornerOrnamentDepthRatio(phoneDist),
  };
}

/**
 * 计算金额格底部小写数字（如 ¥100）在打印/PDF 态下避开左下/右下角花纹的对齐与上移比例
 * @param {{ colIndex: number, itemsPerPage: number, textWidthRatio?: number, tableWidthRatio?: number }} options
 */
export function resolveBottomNumericPlacement({
  colIndex,
  itemsPerPage,
  textWidthRatio = 28 / 841.89,
  tableWidthRatio = (841.89 - 60) / 841.89,
}) {
  if (!Number.isFinite(colIndex) || !Number.isFinite(itemsPerPage) || itemsPerPage <= 0) {
    return { align: "center", liftRatio: 0 };
  }
  const colWidthRatio = tableWidthRatio / itemsPerPage;
  const pad = 4 / 841.89;
  const clampedText = Math.min(textWidthRatio, Math.max(0, colWidthRatio - pad * 2));

  if (colIndex === 0 && itemsPerPage > 1) {
    const minDistLeft = Math.max(pad, colWidthRatio - pad - clampedText);
    return { align: "right", liftRatio: getCornerOrnamentDepthRatio(minDistLeft) };
  }
  if (colIndex === itemsPerPage - 1 && itemsPerPage > 1) {
    const minDistRight = Math.max(pad, colWidthRatio - pad - clampedText);
    return { align: "left", liftRatio: getCornerOrnamentDepthRatio(minDistRight) };
  }

  const centeredLeft = colIndex * colWidthRatio + (colWidthRatio - clampedText) / 2;
  const centeredRight = (itemsPerPage - 1 - colIndex) * colWidthRatio + (colWidthRatio - clampedText) / 2;
  return { align: "center", liftRatio: getCornerOrnamentDepthRatio(Math.min(centeredLeft, centeredRight)) };
}

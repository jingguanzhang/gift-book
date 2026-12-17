import { ASSETS } from "./constants.js";

/**
 * 主题配置（新增皮肤时同步在 styles/tokens.css 添加对应 class）
 */
export const DEFAULT_THEME_ID = "theme-festive";

export const THEMES = Object.freeze([
  {
    id: "theme-festive",
    label: "喜庆红 (喜事)",
    giftLabel: "贺礼",
    giftItemLabel: "礼品",
    primaryHex: "#cc0000",
    showSupportButton: true,
    assets: Object.freeze({
      pageBg: ASSETS.pageBgFestive,
      coverFront: ASSETS.coverFrontFestive,
      coverBack: ASSETS.coverBackFestive,
    }),
    formatSpeech: (name, amountChinese) => `${name} 贺礼 ${amountChinese}`,
    styleDefaults: {
      name: { size: 20, color: "#333333", font: "" },
      type: { size: 20, color: "#cc0000", font: "" },
      amountChinese: { size: 20, color: "#333333", font: "" },
      coverText: { size: 30, color: "#f5d4ab", font: "" },
      remarkMeta: { size: 11, color: "#666666", font: "" },
      pageInfo: { themeColor: "#b91c1c", baseColor: "#1f2937", font: "" },
    },
    pdfDefaults: {
      name: { fontSize: 25, color: "#333333" },
      label: { fontSize: 22, color: "#cc0000" },
      amount: { fontSize: 25, color: "#333333" },
      coverText: { fontSize: 30, color: "#f5d4ab" },
      remarkMeta: { fontSize: 9, color: "#555555" },
      pageInfo: { fontSize: 12, themeColor: "#ec403c", baseColor: "#1f2937" },
    },
  },
  {
    id: "theme-solemn",
    label: "肃穆灰 (白事)",
    giftLabel: "礼金",
    giftItemLabel: "礼品",
    primaryHex: "#374151",
    showSupportButton: false,
    assets: Object.freeze({
      pageBg: ASSETS.pageBgSolemn,
      coverFront: ASSETS.coverFrontSolemn,
      coverBack: ASSETS.coverBackSolemn,
    }),
    formatSpeech: (name, amountChinese) => `${name}，${amountChinese}`,
    styleDefaults: {
      name: { size: 20, color: "#333333", font: "" },
      type: { size: 20, color: "#000000", font: "" },
      amountChinese: { size: 20, color: "#333333", font: "" },
      coverText: { size: 30, color: "#ffffff", font: "" },
      remarkMeta: { size: 11, color: "#333333", font: "" },
      pageInfo: { themeColor: "#000000", baseColor: "#000000", font: "" },
    },
    pdfDefaults: {
      name: { fontSize: 25, color: "#333333" },
      label: { fontSize: 22, color: "#000000" },
      amount: { fontSize: 25, color: "#333333" },
      coverText: { fontSize: 30, color: "#ffffff" },
      remarkMeta: { fontSize: 9, color: "#000000" },
      pageInfo: { fontSize: 12, themeColor: "#000000", baseColor: "#000000" },
    },
  },
]);

const THEME_MAP = new Map(THEMES.map((t) => [t.id, t]));

/**
 * 获取主题配置，未知 ID 回退至默认主题
 * @param {string} [themeId]
 */
export function getTheme(themeId) {
  return THEME_MAP.get(themeId) || THEME_MAP.get(DEFAULT_THEME_ID);
}

/**
 * 解析 Hex (#RGB / #RRGGBB) 与 rgb(r, g, b) 为 pdf-lib rgb 对象
 * @param {string|object} input
 * @param {{ rgb: (r: number, g: number, b: number) => any }} pdfLib
 */
function parsePdfColor(input, pdfLib) {
  if (typeof input === "object" && input !== null) return input;
  const { rgb } = pdfLib;
  const black = rgb(0, 0, 0);
  const str = String(input || "").trim();
  if (!str) return black;

  if (str.startsWith("#")) {
    const hex = str.slice(1);
    if (!/^[0-9a-fA-F]{3,6}$/.test(hex)) return black;
    const full = hex.length === 3 ? hex.split("").map((c) => c + c).join("") : hex;
    if (full.length !== 6) return black;
    const n = parseInt(full, 16);
    return rgb((n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
  }

  if (str.toLowerCase().startsWith("rgb")) {
    const match = str.match(/[\d.]+/g);
    if (match && match.length >= 3) {
      const [r, g, b] = match.map(Number);
      if ([r, g, b].every(Number.isFinite)) {
        return rgb(r / 255, g / 255, b / 255);
      }
    }
  }

  return black;
}

/**
 * 解析 PDF 样式对象与常用画笔色板
 * @param {object} overrides
 * @param {{ rgb: (r: number, g: number, b: number) => any }} pdfLib
 */
export function buildPdfStyles(overrides = {}, pdfLib) {
  const getNum = (val, def) => (Number.isFinite(Number(val)) && Number(val) > 0 ? Number(val) : def);
  const getCol = (val, def) => parsePdfColor(val || def, pdfLib);
  const resolve = (key, defSize, defColor) => ({
    fontSize: getNum(overrides[key]?.fontSize, defSize),
    color: getCol(overrides[key]?.color, defColor),
  });

  const styles = {
    name: resolve("name", 20, "#333333"),
    label: resolve("label", 20, "#cc0000"),
    amount: resolve("amount", 20, "#333333"),
    coverText: resolve("coverText", 30, "#f5d4ab"),
    remarkMeta: resolve("remarkMeta", 9, "#555555"),
    pageInfo: {
      fontSize: getNum(overrides.pageInfo?.fontSize, 12),
      themeColor: getCol(overrides.pageInfo?.themeColor, "#ec403c"),
      baseColor: getCol(overrides.pageInfo?.baseColor, "#1f2937"),
    },
  };

  const colors = {
    red: styles.pageInfo.themeColor,
    black: styles.pageInfo.baseColor,
    lightOrange: styles.coverText.color,
  };

  return { styles, colors };
}

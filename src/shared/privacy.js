/**
 * 副屏姓名脱敏：关闭隐私模式或为最新记录时原样展示
 * @param {string} name
 * @param {boolean} hidePrivacy
 * @param {boolean} isLatest
 * @returns {string}
 */
export function maskName(name, hidePrivacy, isLatest) {
  const str = String(name || "");
  if (!hidePrivacy || isLatest) return str;
  const chars = Array.from(str);
  if (chars.length <= 1) return str;
  if (chars.length <= 3) return `${chars[0]}**`;
  return `${chars.slice(0, 2).join("")}**`;
}

/**
 * 两字姓名中间加全角空格，便于传统竖排对齐
 * @param {string} name
 * @returns {string}
 */
export function formatVerticalName(name) {
  const chars = Array.from(String(name || ""));
  return chars.length === 2 ? `${chars[0]}\u3000${chars[1]}` : chars.join("");
}

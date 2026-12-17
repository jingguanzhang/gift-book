const pad = (num) => String(num).padStart(2, "0");

/**
 * 获取当前日期与时间字符串
 * @param {Date} [now]
 * @returns {{ date: string, time: string }}
 */
export function getCurrentDateTime(now = new Date()) {
  return {
    date: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
    time: `${pad(now.getHours())}:${pad(now.getMinutes())}`,
  };
}

/**
 * 解析事项日期信息
 * @param {string|Date|number} dateInput
 */
export function getEventDateInfo(dateInput) {
  const date = new Date(dateInput);
  if (Number.isNaN(date.getTime())) {
    return { date, formattedDisplay: "", localeDate: "" };
  }
  return {
    date,
    formattedDisplay: `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`,
    localeDate: date.toLocaleDateString("zh-CN"),
  };
}

/**
 * 生成用于文件名的时间戳（YYYY-MM-DD_HH-mm-ss，避免 Windows/macOS 非法字符 `:`）
 * @param {Date} [date]
 */
export function formatTimestampForFilename(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}_${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}`;
}

/**
 * 生成打印/PDF 页脚用本地时间（YYYY-MM-DD HH:mm:ss）
 * @param {Date} [date]
 */
export function formatLocalDateTime(date = new Date()) {
  return date.toLocaleString("sv-SE");
}

/**
 * 格式化中文展示时间
 * @param {string|Date|number} input
 */
export function formatZhDateTime(input) {
  const date = new Date(input);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("zh-CN");
}

/**
 * 清理文件名中的非法字符
 * @param {string} name
 * @param {string} [fallback="礼簿"]
 */
export function sanitizeFilename(name, fallback = "礼簿") {
  return String(name || fallback).replace(/[\\/:*?"<>|]/g, "_");
}

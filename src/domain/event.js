import { CONFIG, DEFAULT_PRINT_OPTIONS } from "../config/constants.js";

/**
 * 获取事项生效的每页条数
 * @param {object|null|undefined} event
 * @returns {number}
 */
export function getItemsPerPage(event) {
  const val = parseInt(event?.itemsPerPage, 10);
  if (Number.isFinite(val) && val > 0) {
    return clampItemsPerPage(val);
  }
  return CONFIG.ITEMS_PER_PAGE;
}

/**
 * 将每页条数限制在允许区间 [6, 20]
 * @param {number|string} value
 * @returns {number}
 */
export function clampItemsPerPage(value) {
  const parsed = parseInt(value, 10);
  if (!Number.isFinite(parsed)) return CONFIG.ITEMS_PER_PAGE;
  return Math.min(Math.max(parsed, CONFIG.MIN_ITEMS_PER_PAGE), CONFIG.MAX_ITEMS_PER_PAGE);
}

/**
 * 合并默认打印选项
 * @param {object|null|undefined} printOptions
 */
export function mergePrintOptions(printOptions) {
  return {
    ...DEFAULT_PRINT_OPTIONS,
    ...(printOptions || {}),
  };
}

/**
 * 判断事项是否已结束
 * @param {object} event
 * @param {Date} [now]
 */
export function isEventEnded(event, now = new Date()) {
  if (!event?.endDateTime) return false;
  return now > new Date(event.endDateTime);
}

/**
 * 判断当前是否超出事项有效录入时间
 * @param {object} event
 * @param {Date} [now]
 */
export function isOutOfEventTime(event, now = new Date()) {
  if (!event?.startDateTime || !event?.endDateTime) return false;
  return now < new Date(event.startDateTime) || now > new Date(event.endDateTime);
}

/**
 * 校验起止时间合法性
 * @param {string} startDateTime
 * @param {string} endDateTime
 */
export function isValidEventTimeRange(startDateTime, endDateTime) {
  if (!startDateTime || !endDateTime) return false;
  const start = new Date(startDateTime);
  const end = new Date(endDateTime);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return false;
  return start < end;
}

/**
 * 清理旧版误持久化的全量系统字体列表，减小存储体积
 * @param {object} event
 */
export function stripLegacyLocalFonts(event) {
  if (!event || !event.customStyle || !("localFonts" in event.customStyle)) return event;
  const { localFonts: _removed, ...restStyle } = event.customStyle;
  return {
    ...event,
    customStyle: restStyle,
  };
}

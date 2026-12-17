import { normalizeRemarkData } from "./remark.js";

/**
 * 计算总页数（至少为 1）
 * @param {number} totalItems
 * @param {number} itemsPerPage
 */
export function getTotalPages(totalItems, itemsPerPage) {
  return Math.ceil(totalItems / itemsPerPage) || 1;
}

/**
 * 获取某条礼金记录的规范化备注中的礼品文本
 * @param {object|null|undefined} giftData
 * @returns {string}
 */
export function getGiftItemText(giftData) {
  return normalizeRemarkData(giftData?.remarkData).gift || "";
}

/**
 * 判断礼金记录是否包含礼品备注（有礼品时占礼金 + 礼品两列）
 * @param {object|null|undefined} giftData
 * @returns {boolean}
 */
export function hasGiftRemark(giftData) {
  return Boolean(getGiftItemText(giftData));
}

/**
 * 计算单条记录占用的列数（未解密记录先按 1 列估算）
 * @param {object|null|undefined} giftData
 * @returns {1|2}
 */
export function getGiftSlotCount(giftData) {
  return hasGiftRemark(giftData) ? 2 : 1;
}

/**
 * 将礼金记录列表展开为按列槽位（含礼品双列）并按每页列数分页
 * 当空间不足时，礼金槽位落在本页末列、礼品槽位落在下一页首列，两者各自独立显示姓名
 * @param {Array<any>} entries
 * @param {number} itemsPerPage
 * @param {(entry: any) => any} [getData]
 */
export function buildGiftSlotLayout(entries, itemsPerPage, getData = (entry) => entry?.data) {
  const safePageSize = Math.max(1, Number(itemsPerPage) || 12);
  const slots = [];
  const recordSlotStart = [];

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const data = getData(entry);
    const remark = data ? normalizeRemarkData(data.remarkData) : {};
    const giftText = remark.gift || "";
    const hasGiftPair = Boolean(giftText);

    recordSlotStart.push(slots.length);
    slots.push({
      kind: "money",
      entry,
      data,
      giftIndex: i,
      remark,
      giftText,
      hasGiftPair,
    });

    if (hasGiftPair) {
      slots.push({
        kind: "gift",
        entry,
        data,
        giftIndex: i,
        remark,
        giftText,
        hasGiftPair: true,
      });
    }
  }

  const totalSlots = slots.length;
  const totalPages = getTotalPages(totalSlots, safePageSize);
  const pages = [];
  for (let p = 0; p < totalPages; p++) {
    pages.push(slots.slice(p * safePageSize, (p + 1) * safePageSize));
  }

  return { slots, pages, totalPages, totalSlots, recordSlotStart };
}

/**
 * 将同一页内属于同一条记录且相邻的（礼金 + 礼品）槽位合并为 2 列姓名分组
 * @param {Array<any>} pageSlots
 */
export function groupPageSlots(pageSlots) {
  const groups = [];
  let i = 0;
  while (i < pageSlots.length) {
    const current = pageSlots[i];
    const next = pageSlots[i + 1];
    if (next && current.hasGiftPair && next.hasGiftPair && current.giftIndex === next.giftIndex) {
      groups.push({
        startCol: i,
        span: 2,
        entry: current.entry,
        data: current.data,
        giftIndex: current.giftIndex,
        remark: current.remark,
        slots: [current, next],
      });
      i += 2;
    } else {
      groups.push({
        startCol: i,
        span: 1,
        entry: current.entry,
        data: current.data,
        giftIndex: current.giftIndex,
        remark: current.remark,
        slots: [current],
      });
      i += 1;
    }
  }
  return groups;
}

/**
 * 获取某页槽位对应的原始记录索引区间（左闭右开）
 * @param {{ pages: Array<Array<{ giftIndex: number }>> }} layout
 * @param {number} page 1-based
 */
export function getRecordIndexRangeForSlotPage(layout, page) {
  const pageSlots = layout.pages[Math.max(0, page - 1)] || [];
  if (pageSlots.length === 0) return { start: 0, end: 0 };
  const start = pageSlots[0].giftIndex;
  const end = pageSlots[pageSlots.length - 1].giftIndex + 1;
  return { start, end };
}

/**
 * 根据事项是否结束决定初始页码（已结束看第 1 页，进行中看最后一页）
 * @param {number} totalItems
 * @param {number} itemsPerPage
 * @param {boolean} ended
 */
export function getInitialPage(totalItems, itemsPerPage, ended) {
  return ended ? 1 : getTotalPages(totalItems, itemsPerPage);
}

/**
 * 获取某页的起止索引（左闭右开）
 * @param {number} page
 * @param {number} itemsPerPage
 * @param {number} totalItems
 */
export function getPageRange(page, itemsPerPage, totalItems) {
  const start = Math.max(0, (page - 1) * itemsPerPage);
  const end = Math.min(start + itemsPerPage, totalItems);
  return { start, end };
}

/**
 * 截断页码至 [1, totalPages]
 */
export function clampPage(page, totalItems, itemsPerPage) {
  const total = getTotalPages(totalItems, itemsPerPage);
  return Math.min(Math.max(1, page), total);
}

/**
 * 获取某条索引所在的页码
 */
export function getPageForIndex(index, itemsPerPage) {
  return Math.floor(Math.max(0, index) / itemsPerPage) + 1;
}

/**
 * 格式化记录在礼簿中的位置标签（1-based）
 * @param {number} zeroBasedIndex
 * @param {number} itemsPerPage
 */
export function formatPositionLabel(zeroBasedIndex, itemsPerPage) {
  const pageNumber = Math.floor(zeroBasedIndex / itemsPerPage) + 1;
  const positionInPage = (zeroBasedIndex % itemsPerPage) + 1;
  return `第${pageNumber}页第${positionInPage}人`;
}

/**
 * 计算总页数（至少为 1）
 * @param {number} totalItems
 * @param {number} itemsPerPage
 */
export function getTotalPages(totalItems, itemsPerPage) {
  return Math.ceil(totalItems / itemsPerPage) || 1;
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

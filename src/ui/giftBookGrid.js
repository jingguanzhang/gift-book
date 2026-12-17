import { isGiftModified } from "../domain/audit.js";
import { hasRemarkData } from "../domain/remark.js";
import { amountToChinese } from "../shared/money.js";
import { formatVerticalName, maskName } from "../shared/privacy.js";

/**
 * 填充单个姓名单元格与金额单元格的 DOM（全部使用 textContent，杜绝 XSS）
 * @param {HTMLElement} nameCell
 * @param {HTMLElement} amountCell
 * @param {object} giftData 解密后的礼金数据（或副屏同步的精简对象）
 * @param {{ mode: "screen"|"print"|"guest", hidePrivacy?: boolean, isLatest?: boolean, amountChinese?: string }} options
 */
export function populateGiftCells(nameCell, amountCell, giftData, options) {
  const { mode, hidePrivacy = false, isLatest = false } = options;
  const isAbolished = mode !== "guest" && giftData.abolished === true;
  const isModified = mode !== "guest" && isGiftModified(giftData);
  const hasRemarks = mode !== "guest" && hasRemarkData(giftData);

  const rawName = mode === "guest" ? maskName(giftData.name, hidePrivacy, isLatest) : String(giftData.name || "");
  const displayName = formatVerticalName(rawName);
  const charLen = Array.from(rawName).length;

  nameCell.replaceChildren();
  const nameDiv = document.createElement("div");
  nameDiv.className = `name${charLen > 4 ? " scale" : ""}${isAbolished ? " opacity-50" : ""}`;
  nameDiv.textContent = displayName;
  nameCell.appendChild(nameDiv);

  if (mode !== "guest" && (hasRemarks || isModified || isAbolished)) {
    const mark = document.createElement("div");
    mark.className = "mark";
    if (hasRemarks) {
      const p = document.createElement("p");
      p.textContent = "*已备注";
      mark.appendChild(p);
    }
    if (isModified) {
      const p = document.createElement("p");
      p.textContent = "*已修改";
      mark.appendChild(p);
    }
    if (isAbolished) {
      const p = document.createElement("p");
      p.className = "text-red-600";
      p.textContent = "*已作废";
      mark.appendChild(p);
    }
    nameCell.appendChild(mark);
  }

  const chinese = options.amountChinese || amountToChinese(giftData.amount);
  const numericStr = String(giftData.amount ?? 0);
  const absDigits = Math.abs(Number(giftData.amount) || 0).toString().length;

  amountCell.replaceChildren();
  const cnDiv = document.createElement("div");
  cnDiv.className = `amount-chinese${chinese.length > 16 ? " scale" : ""}${isAbolished ? " opacity-50 line-through" : ""}`;
  cnDiv.textContent = chinese;

  const numDiv = document.createElement("div");
  numDiv.className = `amount-numeric${absDigits > 8 ? " scale" : ""}${isAbolished ? " opacity-50 line-through" : ""}`;
  numDiv.textContent = `￥${numericStr}`;

  amountCell.append(cnDiv, numDiv);

  if (mode === "guest" && isLatest) {
    nameCell.classList.add("latest-entry");
    amountCell.classList.add("latest-entry");
  }
}

/**
 * 构建一页传统竖排礼簿的三行网格（主屏 / 打印 / 副屏共用）
 * @param {{
 *   items: Array<any>,
 *   itemsPerPage: number,
 *   typeLabel: string,
 *   mode: "screen"|"print"|"guest",
 *   pageOffset?: number,
 *   hidePrivacy?: boolean,
 *   latestGiftId?: any,
 * }} options
 * @returns {DocumentFragment}
 */
export function buildGiftBookRows({ items, itemsPerPage, typeLabel, mode, pageOffset = 0, hidePrivacy = false, latestGiftId = null }) {
  const fragment = document.createDocumentFragment();
  const nameRow = document.createElement("div");
  nameRow.className = "gift-book-row";
  const typeRow = document.createElement("div");
  typeRow.className = "gift-book-row";
  const amountRow = document.createElement("div");
  amountRow.className = "gift-book-row";

  for (let i = 0; i < itemsPerPage; i++) {
    const entry = items[i];
    const giftData = mode === "guest" ? entry : entry?.data;

    const nameCell = document.createElement("div");
    nameCell.className = "book-cell name-cell";

    const typeCell = document.createElement("div");
    typeCell.className = "book-cell type-cell";
    typeCell.textContent = typeLabel;

    const amountCell = document.createElement("div");
    amountCell.className = "book-cell amount-cell";

    if (giftData) {
      const isLatest = mode === "guest" && latestGiftId !== null && latestGiftId !== undefined && entry.id === latestGiftId;
      populateGiftCells(nameCell, amountCell, giftData, {
        mode,
        hidePrivacy,
        isLatest,
        amountChinese: mode === "guest" ? entry.amountChinese : undefined,
      });

      if (mode === "screen") {
        const giftIndex = String(pageOffset + i);
        nameCell.dataset.giftIndex = giftIndex;
        amountCell.dataset.giftIndex = giftIndex;
      }
    }

    nameRow.appendChild(nameCell);
    typeRow.appendChild(typeCell);
    amountRow.appendChild(amountCell);
  }

  fragment.append(nameRow, typeRow, amountRow);
  return fragment;
}

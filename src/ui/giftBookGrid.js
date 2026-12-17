import { isGiftModified } from "../domain/audit.js";
import { groupPageSlots } from "../domain/pagination.js";
import { normalizeRemarkData } from "../domain/remark.js";
import { DEFAULT_REMARK_DISPLAY, resolveBottomNumericPlacement, resolveCornerMetaPlacement } from "../domain/style.js";
import { amountToChinese } from "../shared/money.js";
import { formatVerticalName, maskName } from "../shared/privacy.js";

/**
 * 根据文本长度返回自适应缩放系数（供 CSS calc(var(--*-font-size) * var(--*-scale)) 使用）
 * @param {string} text
 * @param {Array<[number, number]>} thresholds 按长度升序的 [最大长度, 缩放系数]
 * @param {number} minScale
 */
function pickTextScale(text, thresholds, minScale) {
  const len = Array.from(String(text || "")).length;
  for (const [limit, scale] of thresholds) {
    if (len <= limit) return scale;
  }
  return minScale;
}

/**
 * 填充单个姓名单元格（支持 1 列或合并 2 列、关系小字及主屏/打印态地址/电话角标，全部使用 textContent）
 * @param {HTMLElement} nameCell
 * @param {object} giftData
 * @param {{
 *   mode: "screen"|"print"|"guest",
 *   hidePrivacy?: boolean,
 *   isLatest?: boolean,
 *   span?: 1|2,
 *   startCol?: number,
 *   itemsPerPage?: number,
 *   remarkDisplay?: { address?: boolean, relation?: boolean, phone?: boolean },
 * }} options
 */
export function populateNameCell(nameCell, giftData, options) {
  const {
    mode,
    hidePrivacy = false,
    isLatest = false,
    span = 1,
    startCol,
    itemsPerPage,
    remarkDisplay = DEFAULT_REMARK_DISPLAY,
  } = options;
  const isAbolished = mode !== "guest" && giftData.abolished === true;
  const isModified = mode !== "guest" && isGiftModified(giftData);
  const remark = mode !== "guest" ? normalizeRemarkData(giftData.remarkData) : {};

  const showAddress = mode !== "guest" && remarkDisplay.address !== false && Boolean(remark.address);
  const showPhone = mode !== "guest" && remarkDisplay.phone !== false && Boolean(remark.phone);
  const showRelation = mode !== "guest" && remarkDisplay.relation !== false && Boolean(remark.relation);
  const hasStatus = mode !== "guest" && (isModified || isAbolished);
  const metaPlacement = resolveCornerMetaPlacement({
    startCol,
    span,
    itemsPerPage,
    hasAddress: showAddress,
    avoidCorners: mode === "print",
    tableWidthRatio: (297 - 19) / 297,
  });

  const rawName = mode === "guest" ? maskName(giftData.name, hidePrivacy, isLatest) : String(giftData.name || "");
  const displayName = formatVerticalName(rawName);
  const charLen = Array.from(rawName).length;

  nameCell.replaceChildren();
  nameCell.classList.toggle("name-cell-merged", span === 2);
  nameCell.classList.toggle("has-relation", showRelation);
  nameCell.classList.toggle("has-status", hasStatus);
  nameCell.classList.toggle("has-bottom-marks", showRelation || hasStatus);

  if (showAddress) {
    const addrDiv = document.createElement("div");
    addrDiv.className = `meta-address${metaPlacement.addressSide === "right" ? " meta-pos-right" : ""}`;
    if (metaPlacement.addressTopRatio > 0) {
      addrDiv.style.setProperty("--meta-address-top", `${(metaPlacement.addressTopRatio * 210).toFixed(1)}mm`);
    }
    const scale =
      span === 2
        ? pickTextScale(
            remark.address,
            [
              [18, 1],
              [30, 0.9],
              [46, 0.8],
              [64, 0.7],
            ],
            0.6
          )
        : pickTextScale(
            remark.address,
            [
              [14, 1],
              [22, 0.88],
              [34, 0.76],
              [50, 0.66],
            ],
            0.56
          );
    addrDiv.style.setProperty("--meta-scale", String(scale));
    addrDiv.textContent = remark.address;
    nameCell.appendChild(addrDiv);
  }

  const nameDiv = document.createElement("div");
  nameDiv.className = `name${charLen > 4 ? " scale" : ""}${isAbolished ? " opacity-50" : ""}`;
  nameDiv.textContent = displayName;
  nameCell.appendChild(nameDiv);

  if (showPhone) {
    const phoneDiv = document.createElement("div");
    phoneDiv.className = `meta-phone${metaPlacement.phoneSide === "left" ? " meta-pos-left" : ""}`;
    if (metaPlacement.phoneTopRatio > 0) {
      phoneDiv.style.setProperty("--meta-phone-top", `${(metaPlacement.phoneTopRatio * 210).toFixed(1)}mm`);
    }
    const scale = pickTextScale(
      remark.phone,
      [
        [16, 1],
        [24, 0.86],
        [34, 0.74],
      ],
      0.62
    );
    phoneDiv.style.setProperty("--meta-scale", String(scale));
    phoneDiv.textContent = remark.phone;
    nameCell.appendChild(phoneDiv);
  }

  if (mode !== "guest" && (showRelation || isModified || isAbolished)) {
    const bottom = document.createElement("div");
    bottom.className = "name-bottom-marks";

    if (showRelation) {
      const relEl = document.createElement("p");
      relEl.className = "mark-relation";
      const factor = span === 2 ? 2 : 1;
      const scale = pickTextScale(
        remark.relation,
        [
          [4 * factor, 1],
          [8 * factor, 0.9],
          [12 * factor, 0.8],
          [18 * factor, 0.7],
        ],
        0.62
      );
      relEl.style.setProperty("--meta-scale", String(scale));
      relEl.textContent = remark.relation.replace(/\r?\n/g, " ");
      bottom.appendChild(relEl);
    }

    if (isModified) {
      const p = document.createElement("p");
      p.className = "mark-status";
      p.textContent = "*已修改";
      bottom.appendChild(p);
    }
    if (isAbolished) {
      const p = document.createElement("p");
      p.className = "mark-status text-red-600";
      p.textContent = "*已作废";
      bottom.appendChild(p);
    }
    nameCell.appendChild(bottom);
  }

  if (mode === "guest" && isLatest) {
    nameCell.classList.add("latest-entry");
  }
}

/**
 * 填充单个礼金金额单元格
 */
export function populateAmountCell(amountCell, giftData, options) {
  const { mode, isLatest = false } = options;
  const isAbolished = mode !== "guest" && giftData.abolished === true;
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
    amountCell.classList.add("latest-entry");
  }
}

/**
 * 填充单个礼品内容单元格（竖排、支持多行文本与超长缩放）
 */
export function populateGiftItemCell(cell, giftText, { isAbolished = false } = {}) {
  cell.replaceChildren();
  cell.classList.add("gift-item-cell");
  const textDiv = document.createElement("div");
  const normalized = String(giftText || "").replace(/\r\n/g, "\n");
  const scale = pickTextScale(
    normalized.replace(/\n/g, ""),
    [
      [8, 1],
      [14, 0.85],
      [22, 0.72],
      [34, 0.6],
      [50, 0.5],
    ],
    0.42
  );
  textDiv.className = `gift-item-text${isAbolished ? " opacity-50 line-through" : ""}`;
  textDiv.style.setProperty("--gift-scale", String(scale));
  textDiv.textContent = normalized;
  cell.appendChild(textDiv);
}

/**
 * 填充单个姓名单元格与金额单元格的 DOM（保留兼容导出）
 */
export function populateGiftCells(nameCell, amountCell, giftData, options) {
  populateNameCell(nameCell, giftData, options);
  populateAmountCell(amountCell, giftData, options);
}

/**
 * 构建一页传统竖排礼簿的三行网格（主屏 / 打印 / 副屏共用）
 * @param {{
 *   items?: Array<any>,
 *   slots?: Array<any>,
 *   itemsPerPage: number,
 *   typeLabel: string,
 *   giftItemLabel?: string,
 *   mode: "screen"|"print"|"guest",
 *   pageOffset?: number,
 *   hidePrivacy?: boolean,
 *   latestGiftId?: any,
 *   remarkDisplay?: { address?: boolean, relation?: boolean, phone?: boolean },
 * }} options
 * @returns {DocumentFragment}
 */
export function buildGiftBookRows({
  items = [],
  slots = null,
  itemsPerPage,
  typeLabel,
  giftItemLabel = "礼品",
  mode,
  pageOffset = 0,
  hidePrivacy = false,
  latestGiftId = null,
  remarkDisplay = DEFAULT_REMARK_DISPLAY,
}) {
  const fragment = document.createDocumentFragment();
  const nameRow = document.createElement("div");
  nameRow.className = "gift-book-row";
  const typeRow = document.createElement("div");
  typeRow.className = "gift-book-row";
  const amountRow = document.createElement("div");
  amountRow.className = "gift-book-row";

  const pageSlots = Array.isArray(slots)
    ? slots.slice(0, itemsPerPage)
    : items.slice(0, itemsPerPage).map((entry, idx) => ({
        kind: "money",
        entry,
        data: mode === "guest" ? entry : entry?.data,
        giftIndex: pageOffset + idx,
        hasGiftPair: false,
      }));

  const groups = groupPageSlots(pageSlots);
  let usedCols = 0;

  for (const group of groups) {
    const giftData = mode === "guest" ? group.entry : group.data;
    const isLatest = mode === "guest" && latestGiftId !== null && latestGiftId !== undefined && group.entry?.id === latestGiftId;

    const nameCell = document.createElement("div");
    nameCell.className = "book-cell name-cell";
    if (giftData) {
      populateNameCell(nameCell, giftData, {
        mode,
        hidePrivacy,
        isLatest,
        span: group.span,
        startCol: group.startCol,
        itemsPerPage,
        remarkDisplay,
      });
      if (mode === "screen") {
        nameCell.dataset.giftIndex = String(group.giftIndex);
      }
    } else if (group.span === 2) {
      nameCell.classList.add("name-cell-merged");
    }
    nameRow.appendChild(nameCell);

    for (const slot of group.slots) {
      const slotData = mode === "guest" ? slot.entry : slot.data;
      const typeCell = document.createElement("div");
      typeCell.className = "book-cell type-cell";
      typeCell.textContent = slot.kind === "gift" ? giftItemLabel : typeLabel;

      const amountCell = document.createElement("div");
      amountCell.className = "book-cell amount-cell";

      if (slotData) {
        if (slot.kind === "gift") {
          populateGiftItemCell(amountCell, slot.giftText, {
            isAbolished: mode !== "guest" && slotData.abolished === true,
          });
          if (mode === "screen") {
            amountCell.dataset.giftIndex = String(slot.giftIndex);
            amountCell.dataset.slotKind = "gift";
          }
        } else {
          populateAmountCell(amountCell, slotData, {
            mode,
            isLatest,
            amountChinese: mode === "guest" ? slot.entry?.amountChinese : undefined,
          });
          if (mode === "print") {
            const numericText = `\u00A5${slotData.amount}`;
            const estWidthMm = Math.max(7, numericText.length * 2.35);
            const numericPlacement = resolveBottomNumericPlacement({
              colIndex: usedCols,
              itemsPerPage,
              textWidthRatio: estWidthMm / 297,
              tableWidthRatio: (297 - 19) / 297,
            });
            if (numericPlacement.align === "right") amountCell.classList.add("corner-bottom-left");
            else if (numericPlacement.align === "left") amountCell.classList.add("corner-bottom-right");
            if (numericPlacement.liftRatio > 0) {
              amountCell.classList.add("corner-bottom-lift");
              amountCell.style.setProperty("--corner-num-lift", `${(numericPlacement.liftRatio * 210).toFixed(1)}mm`);
            }
          }
          if (mode === "screen") {
            amountCell.dataset.giftIndex = String(slot.giftIndex);
            amountCell.dataset.slotKind = "money";
          }
        }
      }

      typeRow.appendChild(typeCell);
      amountRow.appendChild(amountCell);
      usedCols += 1;
    }
  }

  for (let i = usedCols; i < itemsPerPage; i++) {
    const nameCell = document.createElement("div");
    nameCell.className = "book-cell name-cell";

    const typeCell = document.createElement("div");
    typeCell.className = "book-cell type-cell";
    typeCell.textContent = typeLabel;

    const amountCell = document.createElement("div");
    amountCell.className = "book-cell amount-cell";

    nameRow.appendChild(nameCell);
    typeRow.appendChild(typeCell);
    amountRow.appendChild(amountCell);
  }

  fragment.append(nameRow, typeRow, amountRow);
  return fragment;
}

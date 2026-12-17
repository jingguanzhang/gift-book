import { buildGiftSlotLayout, formatPositionLabel, groupPageSlots } from "../../../domain/pagination.js";
import { resolveBottomNumericPlacement, resolveCornerMetaPlacement } from "../../../domain/style.js";
import { formatLocalDateTime } from "../../../shared/date.js";
import { formatCurrency, fromCents, toCents } from "../../../shared/money.js";
import { formatVerticalName } from "../../../shared/privacy.js";
import {
  drawCellText,
  drawClampedHorizontalText,
  drawCornerVerticalText,
  drawTextWithFallback,
  measureTextWithFallback,
  wrapPdfText,
} from "./textLayout.js";

/**
 * 预处理 PDF 数据（统一基于未作废的 validData 计算槽位分页、备注索引与总计）
 * @param {Array<object>} data
 * @param {number} itemsPerPage
 */
export function processPdfData(data, itemsPerPage) {
  const validData = data.filter((item) => item && !item.abolished);
  const layout = buildGiftSlotLayout(validData, itemsPerPage, (item) => ({
    remarkData: item.remarkData ?? item.remark,
  }));
  let totalCents = 0;
  /** @type {Record<string, { count: number, cents: number }>} */
  const summaryBuckets = {};
  const remarks = [];

  validData.forEach((item, index) => {
    const cents = toCents(item.amount);
    totalCents += cents;

    const type = item.type || "其他";
    if (!summaryBuckets[type]) summaryBuckets[type] = { count: 0, cents: 0 };
    summaryBuckets[type].count += 1;
    summaryBuckets[type].cents += cents;

    if (item.remark && String(item.remark).trim()) {
      remarks.push({
        name: item.name,
        remark: item.remark,
        position: formatPositionLabel(layout.recordSlotStart[index] ?? index, itemsPerPage),
      });
    }
  });

  /** @type {Record<string, { count: number, total: number }>} */
  const summary = {};
  for (const [type, bucket] of Object.entries(summaryBuckets)) {
    summary[type] = { count: bucket.count, total: fromCents(bucket.cents) };
  }

  return {
    validData,
    slotPages: layout.pages,
    grandTotal: fromCents(totalCents),
    remarks,
    summary,
    totalItems: validData.length,
    mainContentTotalPages: layout.totalPages,
  };
}

/**
 * 在页面铺满背景/封面图（支持 JPG / PNG，按 pdfDoc 缓存已嵌入图片）
 */
function drawFullPageImage(page, embeddedImage) {
  if (!embeddedImage) return;
  const { width, height } = page.getSize();
  page.drawImage(embeddedImage, { x: 0, y: 0, width, height });
}

function drawPageFooter(page, font, texts, { footerMargins, styles, colors, fallbackFonts = [], missingChars = null }) {
  const { width } = page.getSize();
  const { left, right } = footerMargins;
  const y = 17;
  const size = styles.pageInfo?.fontSize || 10;

  if (texts.left) {
    drawTextWithFallback(page, texts.left, { x: left, y, size, font, color: colors.black, fallbackFonts, missingChars });
  }
  if (texts.center) {
    const centerWidth = measureTextWithFallback(texts.center, size, font, fallbackFonts);
    drawTextWithFallback(page, texts.center, { x: (width - centerWidth) / 2, y, size, font, color: colors.black, fallbackFonts, missingChars });
  }
  if (texts.right) {
    const rightWidth = measureTextWithFallback(texts.right, size, font, fallbackFonts);
    drawTextWithFallback(page, texts.right, { x: width - right - rightWidth, y, size, font, color: colors.black, fallbackFonts, missingChars });
  }
}

export function renderCoverPage(ctx) {
  const { pdfDoc, fonts, images, options, pageSize, styles, colors, fallbackFonts = [], missingChars = null } = ctx;
  if (!options.printCover || !images.cover) return;

  const coverPage = pdfDoc.addPage(pageSize);
  drawFullPageImage(coverPage, images.cover);

  const coverFont = fonts.coverFont || fonts.formalFont;
  const coverColor = styles.coverText?.color || colors.lightOrange;
  const coverFontSize = styles.coverText?.fontSize || 26;

  if (options.showCoverTitle && options.title) {
    const titleWidth = measureTextWithFallback(options.title, coverFontSize, coverFont, fallbackFonts);
    drawTextWithFallback(coverPage, options.title, {
      x: (pageSize[0] - titleWidth) / 2,
      y: 115,
      size: coverFontSize,
      font: coverFont,
      color: coverColor,
      fallbackFonts,
      missingChars,
    });
  }
  if (options.showCoverTitle && options.subtitle) {
    const subtitleWidth = measureTextWithFallback(options.subtitle, coverFontSize, coverFont, fallbackFonts);
    drawTextWithFallback(coverPage, options.subtitle, {
      x: (pageSize[0] - subtitleWidth) / 2,
      y: 80,
      size: coverFontSize,
      font: coverFont,
      color: coverColor,
      fallbackFonts,
      missingChars,
    });
  }
  if (options.partIndex && options.showCoverTitle) {
    drawTextWithFallback(coverPage, `P${options.partIndex}`, {
      x: 90,
      y: pageSize[1] - 120,
      font: coverFont,
      size: coverFontSize + 20,
      color: coverColor,
      opacity: 0.9,
      fallbackFonts,
      missingChars,
    });
  }
}

export function renderGiftsPages(ctx, processed) {
  const { pdfDoc, fonts, images, options, pageSize, mainPageMargins: margin, styles, colors, fallbackFonts = [], missingChars = null } = ctx;
  const { slotPages, mainContentTotalPages } = processed;
  const [pageWidth, pageHeight] = pageSize;

  const tableWidth = pageWidth - margin.left - margin.right;
  const tableHeight = pageHeight - margin.top - margin.bottom;
  const colWidth = tableWidth / options.itemsPerPage;
  const giftTitleHeight = tableHeight * 0.15;
  const nameHeight = (tableHeight - giftTitleHeight) / 2;
  const amountContainerHeight = nameHeight;
  const numericAmountHeight = 25;
  const chineseAmountHeight = amountContainerHeight - numericAmountHeight;
  const numericColor = styles.pageInfo.baseColor;
  const metaStyle = styles.remarkMeta || { fontSize: 9, color: colors.black };
  const metaFont = fonts.remarkMetaFont || fonts.formalFont;
  const remarkDisplay = options.remarkDisplay || { address: true, relation: true, phone: true };
  const giftItemLabel = options.giftItemLabel || "礼品";
  const generatedAt = formatLocalDateTime();

  for (let p = 0; p < mainContentTotalPages; p++) {
    const page = pdfDoc.addPage(pageSize);
    drawFullPageImage(page, images.bg);

    const pageSlots = slotPages[p] || [];
    const groups = groupPageSlots(pageSlots);
    const mergedBoundaries = new Set();
    for (const group of groups) {
      if (group.span === 2) mergedBoundaries.add(group.startCol + 1);
    }

    page.drawRectangle({ x: margin.left, y: margin.bottom, width: tableWidth, height: tableHeight, borderColor: colors.red, borderWidth: 2 });
    const line1Y = margin.bottom + amountContainerHeight;
    const line2Y = line1Y + giftTitleHeight;
    page.drawLine({ start: { x: margin.left, y: line1Y }, end: { x: pageWidth - margin.right, y: line1Y }, color: colors.red, thickness: 1 });
    page.drawLine({ start: { x: margin.left, y: line2Y }, end: { x: pageWidth - margin.right, y: line2Y }, color: colors.red, thickness: 1 });

    for (let i = 1; i < options.itemsPerPage; i++) {
      const lineX = margin.left + i * colWidth;
      const topY = mergedBoundaries.has(i) ? line2Y : pageHeight - margin.top;
      page.drawLine({ start: { x: lineX, y: margin.bottom }, end: { x: lineX, y: topY }, color: colors.red, thickness: 1 });
    }

    let pageSubtotalCents = 0;

    for (const group of groups) {
      const item = group.entry;
      const remark = group.remark || {};
      const groupX = margin.left + group.startCol * colWidth;
      const groupWidth = group.span * colWidth;
      const name = formatVerticalName(item.name);

      drawCellText(page, name, fonts.mainFont, {
        x: groupX,
        y: line2Y,
        cellWidth: groupWidth,
        cellHeight: nameHeight,
        initialFontSize: styles.name.fontSize,
        minFontSize: 8,
        color: styles.name.color,
        isVertical: true,
        letterSpacing: options.letterSpacing,
        fallbackFonts,
        missingChars,
      });

      let relationHeight = 0;
      if (remarkDisplay.relation !== false && remark.relation) {
        relationHeight = drawClampedHorizontalText(page, remark.relation, metaFont, {
          x: groupX + 4,
          yBottom: line2Y + 3,
          maxWidth: groupWidth - 8,
          initialFontSize: metaStyle.fontSize,
          minFontSize: 4.5,
          maxLines: 2,
          color: metaStyle.color,
          align: "center",
          fallbackFonts,
          missingChars,
        });
      }

      const sideBottom = line2Y + 3 + (relationHeight > 0 ? relationHeight + 2 : 0);
      const sideTop = line2Y + nameHeight - 3;
      const sideFreeWidth = (groupWidth - styles.name.fontSize) / 2 - 4;
      const addressMaxWidth = Math.max(10, Math.min(groupWidth * (group.span === 2 ? 0.36 : 0.28), sideFreeWidth));
      const phoneMaxWidth = Math.max(10, Math.min(groupWidth * 0.28, sideFreeWidth));
      const showAddress = remarkDisplay.address !== false && Boolean(remark.address);
      const showPhone = remarkDisplay.phone !== false && Boolean(remark.phone);
      const metaPlacement = resolveCornerMetaPlacement({
        startCol: group.startCol,
        span: group.span,
        itemsPerPage: options.itemsPerPage,
        hasAddress: showAddress,
        avoidCorners: true,
        tableWidthRatio: tableWidth / pageWidth,
      });

      if (showAddress) {
        const addressTop = Math.min(sideTop, line2Y + nameHeight - metaPlacement.addressTopRatio * pageHeight);
        const addressMaxHeight = Math.max(16, addressTop - sideBottom);
        drawCornerVerticalText(page, remark.address, metaFont, {
          ...(metaPlacement.addressSide === "right" ? { xRight: groupX + groupWidth - 3 } : { xLeft: groupX + 3 }),
          yTop: addressTop,
          maxWidth: addressMaxWidth,
          maxHeight: addressMaxHeight,
          initialFontSize: metaStyle.fontSize,
          minFontSize: 3.5,
          letterSpacing: 0.5,
          color: metaStyle.color,
          fallbackFonts,
          missingChars,
        });
      }

      if (showPhone) {
        const phoneTop = Math.min(sideTop, line2Y + nameHeight - metaPlacement.phoneTopRatio * pageHeight);
        const phoneMaxHeight = Math.max(16, phoneTop - sideBottom);
        drawCornerVerticalText(page, remark.phone, metaFont, {
          ...(metaPlacement.phoneSide === "left" ? { xLeft: groupX + 3 } : { xRight: groupX + groupWidth - 3 }),
          yBottom: sideBottom,
          maxWidth: phoneMaxWidth,
          maxHeight: phoneMaxHeight,
          initialFontSize: metaStyle.fontSize,
          minFontSize: 3.5,
          letterSpacing: 0,
          preferSingleColumn: true,
          color: metaStyle.color,
          fallbackFonts,
          missingChars,
        });
      }

      group.slots.forEach((slot, sIdx) => {
        const colX = margin.left + (group.startCol + sIdx) * colWidth;
        if (slot.kind === "gift") {
          drawCellText(page, giftItemLabel, fonts.giftLabelFont, {
            x: colX,
            y: line1Y,
            cellWidth: colWidth,
            cellHeight: giftTitleHeight,
            initialFontSize: styles.label.fontSize,
            minFontSize: 8,
            color: styles.label.color,
            isVertical: true,
            letterSpacing: options.letterSpacing,
            fallbackFonts,
            missingChars,
          });
          drawCellText(page, slot.giftText, fonts.amountFont, {
            x: colX,
            y: margin.bottom,
            cellWidth: colWidth,
            cellHeight: amountContainerHeight,
            initialFontSize: styles.amount.fontSize,
            minFontSize: 6,
            color: styles.amount.color,
            isVertical: true,
            letterSpacing: Math.max(1, options.letterSpacing - 2),
            fallbackFonts,
            missingChars,
          });
          return;
        }

        pageSubtotalCents += toCents(item.amount);
        drawCellText(page, options.giftLabel, fonts.giftLabelFont, {
          x: colX,
          y: line1Y,
          cellWidth: colWidth,
          cellHeight: giftTitleHeight,
          initialFontSize: styles.label.fontSize,
          minFontSize: 8,
          color: styles.label.color,
          isVertical: true,
          letterSpacing: options.letterSpacing,
          fallbackFonts,
          missingChars,
        });
        const numericText = `\u00A5${item.amount}`;
        let numericFontSize = 12;
        while (numericFontSize >= 6 && measureTextWithFallback(numericText, numericFontSize, fonts.formalFont, fallbackFonts) > colWidth * 0.9) {
          numericFontSize -= 0.5;
        }
        const numericWidth = measureTextWithFallback(numericText, numericFontSize, fonts.formalFont, fallbackFonts);
        const numericPlacement = resolveBottomNumericPlacement({
          colIndex: group.startCol + sIdx,
          itemsPerPage: options.itemsPerPage,
          textWidthRatio: numericWidth / pageWidth,
          tableWidthRatio: tableWidth / pageWidth,
        });
        const numericBottomOffset = Math.max(5, numericPlacement.liftRatio * pageHeight);
        const extraBottom = Math.max(0, numericBottomOffset - 5);

        drawCellText(page, item.amountText, fonts.amountFont, {
          x: colX,
          y: margin.bottom + numericAmountHeight + extraBottom,
          cellWidth: colWidth,
          cellHeight: Math.max(24, chineseAmountHeight - extraBottom),
          initialFontSize: styles.amount.fontSize,
          minFontSize: 8,
          color: styles.amount.color,
          isVertical: true,
          letterSpacing: options.letterSpacing,
          fallbackFonts,
          missingChars,
        });
        drawCellText(page, numericText, fonts.formalFont, {
          x: colX,
          y: margin.bottom + numericBottomOffset,
          cellWidth: colWidth,
          cellHeight: numericAmountHeight,
          initialFontSize: numericFontSize,
          minFontSize: 6,
          color: numericColor,
          isVertical: false,
          align: numericPlacement.align,
          horizontalPadding: 4,
          fallbackFonts,
          missingChars,
        });
      });
    }

    let pageInfo = `第 ${p + 1} 页 / 共 ${mainContentTotalPages} 页`;
    if (options.partIndex && options.totalParts) {
      pageInfo += `( P${options.partIndex}/P${options.totalParts} )`;
    }

    drawPageFooter(
      page,
      fonts.formalFont,
      {
        left: `生成日期: ${generatedAt}`,
        center: pageInfo,
        right: `本页小计: ${formatCurrency(fromCents(pageSubtotalCents))}`,
      },
      ctx
    );
  }
}

function drawAppendixHeader(page, font, y, colWidths, marginLeft, red, fallbackFonts = [], missingChars = null) {
  const headers = ["姓名", "位置索引", "备注信息"];
  const rowHeight = 28;
  let x = marginLeft;
  headers.forEach((header, i) => {
    const textWidth = measureTextWithFallback(header, 14, font, fallbackFonts);
    drawTextWithFallback(page, header, {
      x: x + (colWidths[i] - textWidth) / 2,
      y: y - rowHeight + (rowHeight - 14) / 2,
      size: 14,
      font,
      color: red,
      fallbackFonts,
      missingChars,
    });
    if (i < headers.length - 1) {
      page.drawLine({ start: { x: x + colWidths[i], y }, end: { x: x + colWidths[i], y: y - rowHeight }, color: red, thickness: 0.8 });
    }
    x += colWidths[i];
  });
  const tableWidth = colWidths.reduce((a, b) => a + b, 0);
  page.drawLine({ start: { x: marginLeft, y: y - rowHeight }, end: { x: marginLeft + tableWidth, y: y - rowHeight }, color: red, thickness: 1.2 });
  return rowHeight;
}

function drawAppendixRow(page, font, rowData, y, rowHeight, colWidths, wrappedLines, marginLeft, colors, fallbackFonts = [], missingChars = null) {
  const cells = [rowData.name, rowData.position, wrappedLines];
  let x = marginLeft;
  const fontSize = 11;
  for (let i = 0; i < cells.length; i++) {
    const cellWidth = colWidths[i];
    if (i < 2) {
      const textWidth = measureTextWithFallback(cells[i], fontSize, font, fallbackFonts);
      drawTextWithFallback(page, cells[i], {
        x: x + (cellWidth - textWidth) / 2,
        y: y - rowHeight + (rowHeight - fontSize) / 2,
        size: fontSize,
        font,
        color: colors.black,
        fallbackFonts,
        missingChars,
      });
    } else {
      const lines = cells[i];
      const lineHeight = fontSize + 4;
      const totalTextHeight = lines.length * lineHeight;
      let offsetY = y - rowHeight + (rowHeight - totalTextHeight) / 2 + totalTextHeight - fontSize;
      lines.forEach((lineText) => {
        drawTextWithFallback(page, lineText.trim(), {
          x: x + 5,
          y: offsetY,
          size: fontSize,
          font,
          color: colors.black,
          fallbackFonts,
          missingChars,
        });
        offsetY -= lineHeight;
      });
    }
    if (i < colWidths.length - 1) {
      page.drawLine({ start: { x: x + cellWidth, y }, end: { x: x + cellWidth, y: y - rowHeight }, color: colors.red, thickness: 0.8 });
    }
    x += cellWidth;
  }
  page.drawLine({ start: { x: marginLeft, y: y - rowHeight }, end: { x, y: y - rowHeight }, color: colors.red, thickness: 0.8 });
}

export function renderRemarkAppendix(ctx, processed) {
  const { pdfDoc, fonts, images, options, pageSize, appendixMargins: margin, colors, fallbackFonts = [], missingChars = null } = ctx;
  const remarks = processed.remarks;
  if (options.printAppendix === false || remarks.length === 0) return;

  const mainFont = fonts.formalFont;
  const [pageWidth, pageHeight] = pageSize;
  const colWidths = [120, 160, pageWidth - margin.left - margin.right - 280];
  const tableWidth = colWidths.reduce((a, b) => a + b, 0);

  let page = pdfDoc.addPage(pageSize);
  let cursorY = pageHeight - margin.top;
  const appendixPages = [page];
  /** @type {Record<number, number>} */
  const pageBottoms = {};

  drawFullPageImage(page, images.bg);

  const title = "附录：宾客备注";
  const titleWidth = measureTextWithFallback(title, 28, mainFont, fallbackFonts);
  drawTextWithFallback(page, title, { x: (pageWidth - titleWidth) / 2, y: cursorY, size: 28, font: mainFont, color: colors.red, fallbackFonts, missingChars });
  cursorY -= 40;
  const tableTopYOnFirstPage = cursorY;

  cursorY -= drawAppendixHeader(page, mainFont, cursorY, colWidths, margin.left, colors.red, fallbackFonts, missingChars);

  for (const row of remarks) {
    const { lines, height } = wrapPdfText(row.remark, mainFont, 11, colWidths[2] - 12, fallbackFonts);
    const rowHeight = Math.max(30, height + 10);

    if (cursorY - rowHeight < margin.bottom) {
      pageBottoms[appendixPages.length - 1] = cursorY;
      page = pdfDoc.addPage(pageSize);
      appendixPages.push(page);
      drawFullPageImage(page, images.bg);
      cursorY = pageHeight - margin.top;
      cursorY -= drawAppendixHeader(page, mainFont, cursorY, colWidths, margin.left, colors.red, fallbackFonts, missingChars);
    }
    drawAppendixRow(page, mainFont, row, cursorY, rowHeight, colWidths, lines, margin.left, colors, fallbackFonts, missingChars);
    cursorY -= rowHeight;
  }
  pageBottoms[appendixPages.length - 1] = cursorY;

  const generatedAt = formatLocalDateTime();
  appendixPages.forEach((p, idx) => {
    drawPageFooter(
      p,
      fonts.formalFont,
      {
        left: `生成日期: ${generatedAt}`,
        center: `附录 第 ${idx + 1} / ${appendixPages.length} 页`,
        right: options.partIndex && options.totalParts ? `P${options.partIndex}/P${options.totalParts}` : null,
      },
      ctx
    );
    const topY = idx === 0 ? tableTopYOnFirstPage : pageHeight - margin.top;
    const bottomY = pageBottoms[idx];
    p.drawLine({ start: { x: margin.left, y: topY }, end: { x: margin.left + tableWidth, y: topY }, color: colors.red, thickness: 1.2 });
    p.drawLine({ start: { x: margin.left, y: topY }, end: { x: margin.left, y: bottomY }, color: colors.red, thickness: 1.2 });
    p.drawLine({ start: { x: margin.left + tableWidth, y: topY }, end: { x: margin.left + tableWidth, y: bottomY }, color: colors.red, thickness: 1.2 });
    p.drawLine({ start: { x: margin.left, y: bottomY }, end: { x: margin.left + tableWidth, y: bottomY }, color: colors.red, thickness: 1.2 });
  });
}

export function renderSummaryAppendix(ctx, processed) {
  const { pdfDoc, fonts, images, options, pageSize, appendixMargins: margin, colors, fallbackFonts = [], missingChars = null } = ctx;
  if (options.printSummary === false || Object.keys(processed.summary).length === 0) return;

  const page = pdfDoc.addPage(pageSize);
  drawFullPageImage(page, images.bg);

  const mainFont = fonts.formalFont;
  const [pageWidth, pageHeight] = pageSize;

  const title = "总计";
  const titleWidth = measureTextWithFallback(title, 28, mainFont, fallbackFonts);
  drawTextWithFallback(page, title, {
    x: (pageWidth - titleWidth) / 2,
    y: pageHeight - margin.top,
    size: 28,
    font: mainFont,
    color: colors.red,
    fallbackFonts,
    missingChars,
  });

  const tableTopY = pageHeight - margin.top - 40;
  const tableData = Object.entries(processed.summary).map(([type, values]) => ({
    method: type,
    count: `${values.count} 人`,
    amount: formatCurrency(values.total),
  }));

  if (options.partIndex && options.totalParts) {
    tableData.push({ method: "本部分总计", count: `${processed.totalItems} 人`, amount: formatCurrency(processed.grandTotal) });
    tableData.push({ method: "事项总金额", count: `${options.grandTotalGivers || 0} 人`, amount: formatCurrency(options.grandTotalAmount) });
  } else {
    tableData.push({ method: "总计", count: `${processed.totalItems} 人`, amount: formatCurrency(processed.grandTotal) });
  }

  const tableWidth = pageWidth - margin.left - margin.right;
  const colWidths = [tableWidth * 0.3, tableWidth * 0.25, tableWidth * 0.45];
  const rowHeight = 40;
  const headerHeight = 30;
  let cursorY = tableTopY;

  const headers = ["送礼方式", "人数", "总金额"];
  let currentX = margin.left;
  headers.forEach((headerText, colIndex) => {
    const textWidth = measureTextWithFallback(headerText, 14, mainFont, fallbackFonts);
    drawTextWithFallback(page, headerText, {
      x: currentX + (colWidths[colIndex] - textWidth) / 2,
      y: cursorY - headerHeight / 2 - 6,
      font: mainFont,
      size: 14,
      color: colors.black,
      fallbackFonts,
      missingChars,
    });
    currentX += colWidths[colIndex];
  });
  page.drawLine({ start: { x: margin.left, y: cursorY - headerHeight }, end: { x: margin.left + tableWidth, y: cursorY - headerHeight }, color: colors.red, thickness: 0.8 });
  cursorY -= headerHeight;

  tableData.forEach((rowData) => {
    const cells = [rowData.method, rowData.count, rowData.amount];
    currentX = margin.left;
    cells.forEach((cellText, colIndex) => {
      const textWidth = measureTextWithFallback(cellText, 14, mainFont, fallbackFonts);
      drawTextWithFallback(page, cellText, {
        x: currentX + (colWidths[colIndex] - textWidth) / 2,
        y: cursorY - rowHeight / 2 - 7,
        font: mainFont,
        size: 14,
        color: colors.black,
        fallbackFonts,
        missingChars,
      });
      currentX += colWidths[colIndex];
    });
    page.drawLine({ start: { x: margin.left, y: cursorY - rowHeight }, end: { x: margin.left + tableWidth, y: cursorY - rowHeight }, color: colors.red, thickness: 0.8 });
    cursorY -= rowHeight;
  });

  const tableBottomY = cursorY;
  page.drawLine({ start: { x: margin.left, y: tableTopY }, end: { x: margin.left + tableWidth, y: tableTopY }, color: colors.red, thickness: 1.2 });
  page.drawLine({ start: { x: margin.left, y: tableBottomY }, end: { x: margin.left + tableWidth, y: tableBottomY }, color: colors.red, thickness: 1.2 });
  page.drawLine({ start: { x: margin.left, y: tableTopY }, end: { x: margin.left, y: tableBottomY }, color: colors.red, thickness: 1.2 });
  page.drawLine({ start: { x: margin.left + tableWidth, y: tableTopY }, end: { x: margin.left + tableWidth, y: tableBottomY }, color: colors.red, thickness: 1.2 });

  let lineX = margin.left;
  for (let i = 0; i < colWidths.length - 1; i++) {
    lineX += colWidths[i];
    page.drawLine({ start: { x: lineX, y: tableTopY }, end: { x: lineX, y: tableBottomY }, color: colors.red, thickness: 0.8 });
  }

  if (options.recorder || options.subtitle) {
    const recorderText = options.recorder ? `记账人:  ${options.recorder}` : "";
    const recorderWidth = recorderText ? measureTextWithFallback(recorderText, 18, mainFont, fallbackFonts) : 0;
    const dateWidth = options.subtitle ? measureTextWithFallback(options.subtitle, 18, mainFont, fallbackFonts) : 0;
    const maxWidth = Math.max(recorderWidth, dateWidth);
    const boxStartX = pageWidth - margin.right - maxWidth - 45;
    let signY = tableBottomY - 60;

    if (recorderText) {
      drawTextWithFallback(page, recorderText, {
        x: boxStartX + (maxWidth - recorderWidth) / 2,
        y: signY,
        font: mainFont,
        size: 18,
        color: colors.black,
        fallbackFonts,
        missingChars,
      });
      signY -= 30;
    }
    if (options.subtitle) {
      drawTextWithFallback(page, options.subtitle, {
        x: boxStartX + (maxWidth - dateWidth) / 2,
        y: signY,
        font: mainFont,
        size: 18,
        color: colors.black,
        fallbackFonts,
        missingChars,
      });
    }
  }
}

export function renderBackCoverPage(ctx) {
  const { pdfDoc, images, options, pageSize } = ctx;
  if (options.printEndPage === false || !images.backCover) return;
  const backPage = pdfDoc.addPage(pageSize);
  drawFullPageImage(backPage, images.backCover);
}

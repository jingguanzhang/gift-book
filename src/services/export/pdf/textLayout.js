/**
 * 判断已嵌入的 pdf-lib 字体是否包含指定字符的字形
 * 空白字符视为可绘制；无 fontkit 句柄（如单元测试 mock）默认返回 true
 * @param {any} font
 * @param {string} char
 */
export function hasFontGlyph(font, char) {
  if (!font) return false;
  if (!char || /\s/.test(char)) return true;
  const fkFont = font.embedder?.font;
  if (typeof fkFont?.hasGlyphForCodePoint !== "function") return true;
  const cp = char.codePointAt(0);
  if (cp === undefined) return true;
  return Boolean(fkFont.hasGlyphForCodePoint(cp));
}

/**
 * 为单个字符选择可用字体（主字体优先，其次按顺序遍历回退字体链）
 * 若所有字体均缺字，则记录至 missingChars 集合并回退返回主字体
 * @param {string} char
 * @param {any} primaryFont
 * @param {any[]} [fallbackFonts=[]]
 * @param {Set<string>|null} [missingChars=null]
 */
export function resolveCharFont(char, primaryFont, fallbackFonts = [], missingChars = null) {
  if (hasFontGlyph(primaryFont, char)) return primaryFont;
  for (const fb of fallbackFonts) {
    if (fb && fb !== primaryFont && hasFontGlyph(fb, char)) {
      return fb;
    }
  }
  if (missingChars && char && !/\s/.test(char)) {
    missingChars.add(char);
  }
  return primaryFont || fallbackFonts[0];
}

/**
 * 将字符串按实际命中字体切分为连续片段（正确处理 UTF-16 代理对 / 生僻字）
 * @param {string} text
 * @param {any} primaryFont
 * @param {any[]} [fallbackFonts=[]]
 * @param {Set<string>|null} [missingChars=null]
 * @returns {Array<{ font: any, text: string }>}
 */
export function splitFontRuns(text, primaryFont, fallbackFonts = [], missingChars = null) {
  const runs = [];
  for (const char of String(text || "")) {
    const font = resolveCharFont(char, primaryFont, fallbackFonts, missingChars);
    const last = runs[runs.length - 1];
    if (last && last.font === font) {
      last.text += char;
    } else {
      runs.push({ font, text: char });
    }
  }
  return runs;
}

/**
 * 计算带字体回退的文本渲染宽度
 */
export function measureTextWithFallback(text, fontSize, primaryFont, fallbackFonts = [], missingChars = null) {
  let width = 0;
  for (const run of splitFontRuns(text, primaryFont, fallbackFonts, missingChars)) {
    width += run.font.widthOfTextAtSize(run.text, fontSize);
  }
  return width;
}

/**
 * 绘制带字体回退的水平文本
 */
export function drawTextWithFallback(page, text, { x, y, size, font, color, fallbackFonts = [], missingChars = null, opacity }) {
  let cursorX = x;
  for (const run of splitFontRuns(text, font, fallbackFonts, missingChars)) {
    const opts = { x: cursorX, y, size, font: run.font, color };
    if (opacity !== undefined) opts.opacity = opacity;
    page.drawText(run.text, opts);
    cursorX += run.font.widthOfTextAtSize(run.text, size);
  }
}

/**
 * PDF 文本自动换行（用于备注附录列）
 * 仅将连续 ASCII 词/数字视为整体，保留原始空格，不再在中文字符之间插入多余空格
 */
export function wrapPdfText(text, font, fontSize, maxWidth, fallbackFonts = [], missingChars = null) {
  const lines = [];
  const paragraphs = String(text || "").split(/\r?\n/);
  const measure = (str) => measureTextWithFallback(str, fontSize, font, fallbackFonts, missingChars);

  for (const paragraph of paragraphs) {
    if (paragraph === "") {
      lines.push("");
      continue;
    }
    let currentLine = "";
    const tokens = paragraph.match(/[A-Za-z0-9']+|[\t ]+|./gu) || [];
    for (const token of tokens) {
      const testLine = currentLine + token;
      if (measure(testLine) <= maxWidth) {
        currentLine = testLine;
        continue;
      }
      if (currentLine) {
        lines.push(currentLine.trimEnd());
      }
      if (/^[\t ]+$/.test(token)) {
        currentLine = "";
        continue;
      }
      // 单个超长英文/数字串超出列宽时按字符拆行，防止溢出
      if (measure(token) > maxWidth && token.length > 1) {
        let piece = "";
        for (const ch of token) {
          if (piece && measure(piece + ch) > maxWidth) {
            lines.push(piece);
            piece = ch;
          } else {
            piece += ch;
          }
        }
        currentLine = piece;
      } else {
        currentLine = token;
      }
    }
    if (currentLine) lines.push(currentLine.trimEnd());
  }

  const lineHeight = fontSize + 4;
  return { lines, height: lines.length * lineHeight };
}

/**
 * 在指定单元格内绘制水平或竖排自适应字号文本（最多 3 列，支持自动字体回退与缺字统计）
 */
export function drawCellText(page, text, font, options) {
  const {
    x,
    y,
    cellWidth,
    cellHeight,
    initialFontSize,
    minFontSize,
    color,
    isVertical,
    letterSpacing = 4,
    align = "center",
    horizontalPadding = 4,
    fallbackFonts = [],
    missingChars = null,
  } = options;

  const str = String(text || "");

  if (!isVertical) {
    let fontSize = initialFontSize;
    while (fontSize >= minFontSize && measureTextWithFallback(str, fontSize, font, fallbackFonts) > cellWidth * 0.9) {
      fontSize -= 0.5;
    }
    const textWidth = measureTextWithFallback(str, fontSize, font, fallbackFonts, missingChars);
    let drawX = x + (cellWidth - textWidth) / 2;
    if (align === "left") drawX = x + horizontalPadding;
    else if (align === "right") drawX = x + Math.max(horizontalPadding, cellWidth - horizontalPadding - textWidth);
    drawTextWithFallback(page, str, {
      x: drawX,
      y: y + (cellHeight - fontSize) / 2,
      size: fontSize,
      font,
      color,
      fallbackFonts,
      missingChars,
    });
    return;
  }

  const normalizedStr = str.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const hasExplicitBreaks = normalizedStr.includes("\n");
  const chars = Array.from(normalizedStr.replace(/\n/g, ""));
  if (chars.length === 0) return;

  const cellHeight90 = cellHeight * 0.9;
  const cellWidth90 = cellWidth * 0.9;
  const calcHeight = (count, size) => (count > 0 ? count * size + (count - 1) * letterSpacing : 0);
  const calcWidth = (cols, size) => (cols > 0 ? cols * size + (cols - 1) * letterSpacing : 0);

  if (hasExplicitBreaks) {
    const rawCols = normalizedStr
      .split("\n")
      .map((line) => Array.from(line))
      .filter((col) => col.length > 0);
    let finalFontSize = initialFontSize;
    const maxLen = Math.max(...rawCols.map((c) => c.length));
    while (finalFontSize > minFontSize && (calcHeight(maxLen, finalFontSize) > cellHeight90 || calcWidth(rawCols.length, finalFontSize) > cellWidth90)) {
      finalFontSize -= 0.5;
    }
    if (finalFontSize < minFontSize) finalFontSize = minFontSize;
    const perColLimit = Math.max(1, Math.floor((cellHeight90 + letterSpacing) / (finalFontSize + letterSpacing)));
    const columns = [];
    for (const col of rawCols) {
      for (let i = 0; i < col.length; i += perColLimit) {
        columns.push(col.slice(i, i + perColLimit));
      }
    }
    const maxColLen = Math.max(...columns.map((c) => c.length));
    while (finalFontSize > minFontSize && calcWidth(columns.length, finalFontSize) > cellWidth90) {
      finalFontSize -= 0.5;
    }
    const blockHeight = calcHeight(maxColLen, finalFontSize);
    const blockWidth = calcWidth(columns.length, finalFontSize);
    const blockLeft = x + (cellWidth - blockWidth) / 2;
    const blockTop = y + (cellHeight + blockHeight) / 2;
    columns.forEach((colChars, c) => {
      colChars.forEach((char, r) => {
        const charFont = resolveCharFont(char, font, fallbackFonts, missingChars);
        const charWidth = charFont.widthOfTextAtSize(char, finalFontSize);
        page.drawText(char, {
          x: blockLeft + c * (finalFontSize + letterSpacing) + (finalFontSize - charWidth) / 2,
          y: blockTop - finalFontSize - r * (finalFontSize + letterSpacing),
          size: finalFontSize,
          font: charFont,
          color,
        });
      });
    });
    return;
  }

  const baseMaxCharsPerCol = Math.max(1, Math.floor((cellHeight90 + letterSpacing) / (initialFontSize + letterSpacing)));

  let finalFontSize = initialFontSize;
  let finalColCount = 1;
  let finalCharsPerColForHeight = chars.length;

  const shrinkToFit = (cols, perCol) => {
    while (finalFontSize > minFontSize && (calcHeight(perCol, finalFontSize) > cellHeight90 || calcWidth(cols, finalFontSize) > cellWidth90)) {
      finalFontSize -= 0.5;
    }
  };

  let adaptiveMaxCharsPerCol = baseMaxCharsPerCol;
  if (chars.length > baseMaxCharsPerCol && chars.length <= baseMaxCharsPerCol * 1.5 && baseMaxCharsPerCol >= 4) {
    adaptiveMaxCharsPerCol = chars.length;
  } else if (chars.length > baseMaxCharsPerCol * 2 && chars.length <= baseMaxCharsPerCol * 2.5) {
    adaptiveMaxCharsPerCol = Math.ceil(chars.length / 2);
  } else if (chars.length > baseMaxCharsPerCol * 3) {
    adaptiveMaxCharsPerCol = Math.ceil(chars.length / 3);
  }

  const neededCols = Math.ceil(chars.length / adaptiveMaxCharsPerCol);
  if (neededCols === 1) {
    finalColCount = 1;
    finalCharsPerColForHeight = chars.length;
    shrinkToFit(finalColCount, finalCharsPerColForHeight);
  } else if (neededCols === 2) {
    finalColCount = 2;
    finalCharsPerColForHeight = adaptiveMaxCharsPerCol;
    if (calcHeight(finalCharsPerColForHeight, initialFontSize) > cellHeight90 || calcWidth(finalColCount, initialFontSize) > cellWidth90) {
      finalColCount = 3;
      shrinkToFit(finalColCount, finalCharsPerColForHeight);
    }
  } else {
    finalColCount = 3;
    finalCharsPerColForHeight = adaptiveMaxCharsPerCol;
    shrinkToFit(finalColCount, finalCharsPerColForHeight);
  }

  if (finalFontSize < minFontSize) finalFontSize = minFontSize;

  const blockHeight = calcHeight(finalCharsPerColForHeight, finalFontSize);
  const blockWidth = calcWidth(finalColCount, finalFontSize);
  const blockLeft = x + (cellWidth - blockWidth) / 2;
  const blockBottom = y + (cellHeight - blockHeight) / 2;

  for (let c = 0; c < finalColCount; c++) {
    const colChars = chars.slice(c * adaptiveMaxCharsPerCol, (c + 1) * adaptiveMaxCharsPerCol);
    if (colChars.length === 0) continue;
    const colHeight = calcHeight(colChars.length, finalFontSize);
    const colStartY = blockBottom + (blockHeight - colHeight) / 2 + (colHeight - finalFontSize) + letterSpacing / 2;

    colChars.forEach((char, r) => {
      const charFont = resolveCharFont(char, font, fallbackFonts, missingChars);
      const charWidth = charFont.widthOfTextAtSize(char, finalFontSize);
      page.drawText(char, {
        x: blockLeft + c * (finalFontSize + letterSpacing) + (finalFontSize - charWidth) / 2,
        y: colStartY - r * (finalFontSize + letterSpacing),
        size: finalFontSize,
        font: charFont,
        color,
      });
    });
  }
}

/**
 * 判断字符在 mixed 竖排模式下是否应顺时针旋转 90°（与 CSS text-orientation: mixed 对齐）
 * ASCII 可打印字符（数字/英文字母/半角符号/空格）横躺从上往下读，中文与全角字符保持正立
 */
function isSidewaysMixedChar(ch) {
  return /^[\x20-\x7E]$/.test(ch);
}

/**
 * 获取顺时针旋转 90° 的 pdf-lib 旋转对象（PDF y 轴向上，-90° 即顺时针）
 */
function getRotateCw90() {
  return globalThis.window?.PDFLib?.degrees?.(-90) ?? { type: "degrees", angle: -90 };
}

/**
 * 在单元格角落（左上角地址 / 右下角电话）绘制 mixed 竖排并自适应缩放的小字
 * 汉字正立、ASCII 数字与字母顺时针旋转 90° 从上往下读；超长时自动缩字并在限宽内向右换列
 */
export function drawCornerVerticalText(page, text, font, options) {
  const {
    xLeft,
    xRight,
    yTop,
    yBottom,
    maxWidth,
    maxHeight,
    initialFontSize = 9,
    minFontSize = 3.5,
    letterSpacing = 0.5,
    preferSingleColumn = false,
    color,
    fallbackFonts = [],
    missingChars = null,
  } = options;

  const chars = Array.from(String(text || "").replace(/\r?\n/g, "").trim());
  if (chars.length === 0 || maxWidth <= 0 || maxHeight <= 0) return;

  const resolvedChars = chars.map((char) => ({
    char,
    font: resolveCharFont(char, font, fallbackFonts, null),
    sideways: isSidewaysMixedChar(char),
  }));

  const layoutColumns = (size) => {
    const columns = [];
    let current = { items: [], height: 0 };
    for (const entry of resolvedChars) {
      const advance = entry.sideways ? entry.font.widthOfTextAtSize(entry.char, size) : size;
      const prev = current.items[current.items.length - 1];
      const gap = prev && !(prev.sideways && entry.sideways) ? letterSpacing : 0;
      if (current.items.length > 0 && current.height + gap + advance > maxHeight) {
        columns.push(current);
        current = { items: [{ ...entry, advance, gapBefore: 0 }], height: advance };
      } else {
        current.items.push({ ...entry, advance, gapBefore: gap });
        current.height += gap + advance;
      }
    }
    if (current.items.length > 0) columns.push(current);
    const colGap = Math.max(0.8, size * 0.12);
    const totalWidth = columns.length * size + Math.max(0, columns.length - 1) * colGap;
    return { columns, colGap, totalWidth };
  };

  let fontSize = Math.max(minFontSize, Math.min(initialFontSize, maxWidth));
  let layout = layoutColumns(fontSize);

  if (preferSingleColumn) {
    while (fontSize > minFontSize && layout.columns.length > 1) {
      fontSize = Math.max(minFontSize, Number((fontSize - 0.5).toFixed(2)));
      layout = layoutColumns(fontSize);
    }
  }

  while (fontSize > minFontSize && (layout.totalWidth > maxWidth || layout.columns.some((c) => c.height > maxHeight))) {
    fontSize = Math.max(minFontSize, Number((fontSize - 0.5).toFixed(2)));
    layout = layoutColumns(fontSize);
  }

  const { columns, colGap } = layout;
  const colStep = fontSize + colGap;
  const maxVisibleCols = Math.max(1, Math.floor((maxWidth + colGap) / colStep));
  const visibleCols = columns.slice(0, maxVisibleCols);
  const renderedWidth = visibleCols.length * fontSize + Math.max(0, visibleCols.length - 1) * colGap;
  const leftMostX = xLeft !== undefined ? xLeft : (xRight ?? 0) - renderedWidth;
  const rotateCw90 = getRotateCw90();

  if (missingChars) {
    for (const col of visibleCols) {
      for (const item of col.items) {
        resolveCharFont(item.char, font, fallbackFonts, missingChars);
      }
    }
  }

  visibleCols.forEach((col, c) => {
    const colX = leftMostX + c * colStep;
    let cursorY = yTop !== undefined ? yTop : (yBottom ?? 0) + col.height;

    for (let i = 0; i < col.items.length; ) {
      const item = col.items[i];
      cursorY -= item.gapBefore;

      if (item.sideways) {
        let runText = item.char;
        let runAdvance = item.advance;
        let j = i + 1;
        while (j < col.items.length && col.items[j].sideways && col.items[j].font === item.font && col.items[j].gapBefore === 0) {
          runText += col.items[j].char;
          runAdvance += col.items[j].advance;
          j += 1;
        }
        page.drawText(runText, {
          x: colX + fontSize * 0.14,
          y: cursorY,
          size: fontSize,
          font: item.font,
          color,
          rotate: rotateCw90,
        });
        cursorY -= runAdvance;
        i = j;
      } else {
        const charWidth = item.font.widthOfTextAtSize(item.char, fontSize);
        page.drawText(item.char, {
          x: colX + (fontSize - charWidth) / 2,
          y: cursorY - fontSize * 0.88,
          size: fontSize,
          font: item.font,
          color,
        });
        cursorY -= item.advance;
        i += 1;
      }
    }
  });
}

/**
 * 裁剪文本行并附加省略号使其不超过 maxWidth
 */
function truncateLineWithEllipsis(line, font, fontSize, maxWidth, fallbackFonts) {
  const ellipsis = "…";
  const ellipsisWidth = measureTextWithFallback(ellipsis, fontSize, font, fallbackFonts);
  const chars = Array.from(String(line || ""));
  while (chars.length > 0 && measureTextWithFallback(chars.join(""), fontSize, font, fallbackFonts) + ellipsisWidth > maxWidth) {
    chars.pop();
  }
  return `${chars.join("")}${ellipsis}`;
}

/**
 * 在单元格底部绘制自适应字号、最多 maxLines 行且超长自动省略号的水平文本（用于关系）
 * @returns {number} 实际绘制块高度
 */
export function drawClampedHorizontalText(page, text, font, options) {
  const {
    x,
    yBottom,
    maxWidth,
    initialFontSize = 9,
    minFontSize = 4.5,
    maxLines = 2,
    lineGapRatio = 0.2,
    color,
    align = "center",
    fallbackFonts = [],
    missingChars = null,
  } = options;

  const str = String(text || "").replace(/\r?\n+/g, " ").trim();
  if (!str || maxWidth <= 0) return 0;

  let fontSize = initialFontSize;
  let lines = [];
  while (fontSize >= minFontSize) {
    lines = wrapPdfText(str, font, fontSize, maxWidth, fallbackFonts).lines;
    if (lines.length <= maxLines || fontSize <= minFontSize) break;
    fontSize = Math.max(minFontSize, fontSize - 0.5);
  }

  let finalLines = lines.slice(0, maxLines);
  if (lines.length > maxLines) {
    finalLines[maxLines - 1] = truncateLineWithEllipsis(finalLines[maxLines - 1], font, fontSize, maxWidth, fallbackFonts);
  }

  const lineHeight = fontSize * (1 + lineGapRatio);
  const totalHeight = finalLines.length * lineHeight;
  const topY = yBottom + totalHeight;

  finalLines.forEach((line, idx) => {
    const lineWidth = measureTextWithFallback(line, fontSize, font, fallbackFonts, missingChars);
    let drawX = x;
    if (align === "center") drawX = x + Math.max(0, (maxWidth - lineWidth) / 2);
    else if (align === "right") drawX = x + Math.max(0, maxWidth - lineWidth);
    const drawY = topY - fontSize - idx * lineHeight;
    drawTextWithFallback(page, line, { x: drawX, y: drawY, size: fontSize, font, color, fallbackFonts, missingChars });
  });

  return totalHeight;
}

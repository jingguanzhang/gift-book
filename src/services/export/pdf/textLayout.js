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
    drawTextWithFallback(page, str, {
      x: x + (cellWidth - textWidth) / 2,
      y: y + (cellHeight - fontSize) / 2,
      size: fontSize,
      font,
      color,
      fallbackFonts,
      missingChars,
    });
    return;
  }

  const chars = Array.from(str);
  if (chars.length === 0) return;

  const cellHeight90 = cellHeight * 0.9;
  const cellWidth90 = cellWidth * 0.9;
  const baseMaxCharsPerCol = Math.max(1, Math.floor((cellHeight90 + letterSpacing) / (initialFontSize + letterSpacing)));

  let finalFontSize = initialFontSize;
  let finalColCount = 1;
  let finalCharsPerColForHeight = chars.length;

  const calcHeight = (count, size) => (count > 0 ? count * size + (count - 1) * letterSpacing : 0);
  const calcWidth = (cols, size) => (cols > 0 ? cols * size + (cols - 1) * letterSpacing : 0);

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

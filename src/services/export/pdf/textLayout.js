/**
 * PDF 文本自动换行（用于备注附录列）
 */
export function wrapPdfText(text, font, fontSize, maxWidth) {
  const lines = [];
  const paragraphs = String(text || "").split(/\r?\n/);

  for (const paragraph of paragraphs) {
    if (paragraph === "") {
      lines.push("");
      continue;
    }
    let currentLine = "";
    const tokens = paragraph.match(/[\w']+|[^\s\w]/g) || [];
    for (const token of tokens) {
      const testLine = currentLine ? `${currentLine} ${token}` : token;
      if (font.widthOfTextAtSize(testLine, fontSize) <= maxWidth) {
        currentLine = testLine;
      } else {
        if (currentLine) lines.push(currentLine);
        currentLine = token;
      }
    }
    if (currentLine) lines.push(currentLine);
  }

  const lineHeight = fontSize + 4;
  return { lines, height: lines.length * lineHeight };
}

/**
 * 在指定单元格内绘制水平或竖排自适应字号文本（最多 3 列）
 */
export function drawCellText(page, text, font, options) {
  const { x, y, cellWidth, cellHeight, initialFontSize, minFontSize, color, isVertical, letterSpacing = 4 } = options;

  if (!isVertical) {
    let fontSize = initialFontSize;
    while (fontSize >= minFontSize && font.widthOfTextAtSize(text, fontSize) > cellWidth * 0.9) {
      fontSize -= 0.5;
    }
    const textWidth = font.widthOfTextAtSize(text, fontSize);
    const textHeight = font.heightAtSize(fontSize);
    page.drawText(text, {
      x: x + (cellWidth - textWidth) / 2,
      y: y + (cellHeight - textHeight) / 2 + textHeight / 10,
      size: fontSize,
      font,
      color,
    });
    return;
  }

  const chars = [...String(text || "")];
  if (chars.length === 0) return;

  const cellWidth90 = cellWidth * 0.9;
  const cellHeight90 = cellHeight * 0.9;
  const calcHeight = (numChars, fs) => numChars * (fs + letterSpacing) - (numChars > 0 ? letterSpacing : 0);
  const calcWidth = (numCols, fs) => numCols * fs + (numCols - 1) * letterSpacing;

  const charHeight = initialFontSize + letterSpacing;
  const adaptiveMaxCharsPerCol = Math.max(1, Math.floor((cellHeight90 + letterSpacing) / charHeight));
  const neededCols = Math.ceil(chars.length / adaptiveMaxCharsPerCol);

  let finalColCount;
  let finalFontSize = initialFontSize;
  let finalCharsPerColForHeight;

  const shrinkToFit = (cols, rows) => {
    while (finalFontSize >= minFontSize) {
      if (calcHeight(rows, finalFontSize) <= cellHeight90 && calcWidth(cols, finalFontSize) <= cellWidth90) {
        break;
      }
      finalFontSize -= 0.5;
    }
  };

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
      const charWidth = font.widthOfTextAtSize(char, finalFontSize);
      page.drawText(char, {
        x: blockLeft + c * (finalFontSize + letterSpacing) + (finalFontSize - charWidth) / 2,
        y: colStartY - r * (finalFontSize + letterSpacing),
        size: finalFontSize,
        font,
        color,
      });
    });
  }
}

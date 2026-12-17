import { CONFIG } from "../../config/constants.js";
import { getTheme } from "../../config/themes.js";
import { getItemsPerPage, mergePrintOptions } from "../../domain/event.js";
import { buildGiftSlotLayout, formatPositionLabel } from "../../domain/pagination.js";
import { formatRemarkText, hasRemarkData } from "../../domain/remark.js";
import { computeStatistics } from "../../domain/stats.js";
import { resolveFieldFontFamily, resolveRemarkDisplay } from "../../domain/style.js";
import { formatLocalDateTime, getEventDateInfo } from "../../shared/date.js";
import { escapeHtml } from "../../shared/escape.js";
import { formatCurrency, fromCents, toCents } from "../../shared/money.js";
import { buildGiftBookRows } from "../../ui/giftBookGrid.js";

function appendAppendixPages(printView, activeGifts, recordSlotStart, itemsPerPage, partIndex, totalParts, generatedAt) {
  const withRemarks = activeGifts
    .map((g, idx) => ({ gift: g, indexLabel: formatPositionLabel(recordSlotStart[idx] ?? idx, itemsPerPage) }))
    .filter(({ gift }) => gift.data && hasRemarkData(gift.data));

  if (withRemarks.length === 0) return;

  const ruler = document.createElement("div");
  ruler.style.cssText = `
    position: absolute; top: -9999px; left: -9999px; visibility: hidden;
    font-family: "KaiTi", "楷体", serif; font-weight: bold; letter-spacing: 2px;
    word-break: break-word; padding: 8px; line-height: 2em; width: 103.14mm;
  `;
  document.body.appendChild(ruler);

  try {
    const MAX_HEIGHT = 710;
    const HEADER_HEIGHT = 120;
    const ROW_BORDER = 4;

    const measureHeight = (text) => {
      ruler.textContent = "";
      ruler.innerHTML = escapeHtml(text || " ")
        .replace(/\n/g, "<br>")
        .replace(/  /g, "&nbsp; ");
      return ruler.scrollHeight;
    };

    const splitFitting = (fullText, availableHeight) => {
      if (measureHeight(fullText) <= availableHeight) return [fullText, ""];
      let low = 0;
      let high = fullText.length;
      let best = 0;
      while (low <= high) {
        const mid = Math.floor((low + high) / 2);
        if (measureHeight(fullText.slice(0, mid)) <= availableHeight) {
          best = mid;
          low = mid + 1;
        } else {
          high = mid - 1;
        }
      }
      let splitIdx = best;
      const breakChars = new Set([" ", ",", "，", ".", "。", ";", "；", "!", "！", "?", "？", "\n"]);
      for (let i = best - 1; i > best / 2; i--) {
        if (breakChars.has(fullText[i])) {
          splitIdx = i + 1;
          break;
        }
      }
      if (splitIdx === 0 && fullText.length > 0) splitIdx = 1;
      return [fullText.slice(0, splitIdx), fullText.slice(splitIdx)];
    };

    const pages = [];
    let currentItems = [];
    let remainingHeight = MAX_HEIGHT - HEADER_HEIGHT - 100;

    for (const item of withRemarks) {
      let remainingText = formatRemarkText(item.gift.data.remarkData, " / ");
      let isFirst = true;
      while (remainingText.length > 0) {
        if (remainingHeight <= 50 && currentItems.length > 0) {
          pages.push(currentItems);
          currentItems = [];
          remainingHeight = MAX_HEIGHT - HEADER_HEIGHT;
        }
        const [fit, rest] = splitFitting(remainingText, remainingHeight);
        if (fit.length > 0) {
          const chunkHeight = measureHeight(fit) + ROW_BORDER;
          currentItems.push({ ...item, remarkText: fit, isContinuation: !isFirst });
          remainingHeight -= chunkHeight;
          isFirst = false;
        }
        remainingText = rest;
        if (rest.length > 0) {
          if (currentItems.length > 0) pages.push(currentItems);
          currentItems = [];
          remainingHeight = MAX_HEIGHT - HEADER_HEIGHT;
        }
      }
    }
    if (currentItems.length > 0) pages.push(currentItems);

    const partInfo = partIndex ? `P${partIndex}/P${totalParts}` : "";
    pages.forEach((pageItems, pageIdx) => {
      const pageEl = document.createElement("div");
      pageEl.className = "print-page";

      const rowsHtml = pageItems
        .map((row) => {
          const name = escapeHtml(row.gift.data.name);
          const pos = escapeHtml(row.isContinuation ? " (续上)" : row.indexLabel);
          const remark = escapeHtml(row.remarkText || "无").replace(/\n/g, "<br>");
          return `<tr><td>${name}</td><td>${pos}</td><td class="text-left">${remark}</td></tr>`;
        })
        .join("");

      pageEl.innerHTML = `
        ${pageIdx === 0 ? '<h1 class="print-header">附录：宾客备注</h1>' : ""}
        <table class="print-appendix-table text-lg" style="line-height: 2em;">
          <thead><tr><th>姓名</th><th>记录位置</th><th>备注信息</th></tr></thead>
          <tbody>${rowsHtml}</tbody>
        </table>
        <div class="print-footer">
          <p>生成日期: ${escapeHtml(generatedAt)}</p>
          <p class="print-page-number">备注附录 第 ${pageIdx + 1} / ${pages.length} 页</p>
          <div class="print-footer-totals">${escapeHtml(partInfo)}</div>
        </div>`;
      printView.appendChild(pageEl);
    });
  } finally {
    document.body.removeChild(ruler);
  }
}

function appendSummaryPage(printView, event, activeGifts, partIndex, grandTotalAmount, grandTotalGivers) {
  if (activeGifts.length === 0) return;

  const stats = computeStatistics(activeGifts);
  const dateInfo = getEventDateInfo(event.startDateTime);

  const tableRows = Object.entries(stats.byTypeDetail)
    .filter(([, detail]) => detail.count > 0)
    .map(
      ([type, detail]) =>
        `<tr><td>${escapeHtml(type)}</td><td>${detail.count} 人</td><td>${escapeHtml(formatCurrency(detail.amount))}</td></tr>`
    )
    .join("");

  const totalRowsHtml = partIndex
    ? `
      <tr class="themed-text"><td>本部分总计</td><td>${stats.totalGivers} 人</td><td>${escapeHtml(formatCurrency(stats.totalAmount))}</td></tr>
      <tr class="themed-text"><td>事项总金额</td><td>${grandTotalGivers} 人</td><td>${escapeHtml(formatCurrency(grandTotalAmount))}</td></tr>`
    : `<tr><td>总计</td><td>${stats.totalGivers} 人</td><td>${escapeHtml(formatCurrency(stats.totalAmount))}</td></tr>`;

  const summaryPage = document.createElement("div");
  summaryPage.className = "print-page";
  summaryPage.innerHTML = `
    <h1 class="print-header">总 计</h1>
    <table class="print-appendix-table text-xl" style="line-height: 2em; margin-top: 20px;">
      <thead>
        <tr><th style="width: 20%;">送礼方式</th><th style="width: 20%;">人数</th><th>总金额</th></tr>
      </thead>
      <tbody>
        ${tableRows}
        ${totalRowsHtml}
      </tbody>
    </table>
    <div class="w-[90%] mx-auto flex justify-end mt-20 pr-20">
      <div class="text-center space-y-2 font-bold text-2xl">
        ${event.recorder ? `<p>记账人:  ${escapeHtml(event.recorder)}</p>` : ""}
        <p>${escapeHtml(dateInfo.formattedDisplay)}</p>
      </div>
    </div>`;
  printView.appendChild(summaryPage);
}

/**
 * 从 CSS url("...") 中提取图片地址
 * @param {string} cssValue
 */
function extractCssUrl(cssValue) {
  const match = String(cssValue || "").match(/url\(["']?([^"')]+)["']?\)/);
  return match ? match[1] : null;
}

/**
 * 预加载单张图片并等待像素解码完成（避免首次打印预览出现背景空白）
 * @param {string} url
 */
function preloadAndDecodeImage(url) {
  return new Promise((resolve) => {
    if (!url || typeof Image === "undefined") {
      resolve();
      return;
    }
    const img = new Image();
    let handled = false;
    let decoding = false;
    const done = () => {
      if (handled) return;
      handled = true;
      resolve();
    };
    const onLoaded = () => {
      if (handled || decoding) return;
      decoding = true;
      if (typeof img.decode === "function") {
        img.decode().then(done, done);
      } else {
        done();
      }
    };
    img.onload = onLoaded;
    img.onerror = done;
    img.src = url;
    if (img.complete && img.naturalWidth > 0) {
      onLoaded();
    }
  });
}

/**
 * 等待打印所需图片（下载 + 解码）、按需加载的网页字体就绪及下一帧绘制完成（带超时保护）
 * @param {string[]} urls
 * @param {number} [timeoutMs=4000]
 * @param {string[]} [fontSpecs=[]]
 */
export async function waitForPrintResources(urls, timeoutMs = 4000, fontSpecs = []) {
  const uniqueUrls = [...new Set(urls.filter(Boolean))];
  const tasks = uniqueUrls.map(preloadAndDecodeImage);
  const uniqueFonts = [...new Set(fontSpecs.filter(Boolean))];
  if (typeof document !== "undefined" && document.fonts) {
    if (typeof document.fonts.load === "function") {
      for (const spec of uniqueFonts) {
        tasks.push(document.fonts.load(spec).catch(() => {}));
      }
    }
    if (document.fonts.ready && typeof document.fonts.ready.then === "function") {
      tasks.push(document.fonts.ready.catch(() => {}));
    }
  }
  if (tasks.length > 0) {
    let timer;
    try {
      await Promise.race([
        Promise.all(tasks),
        new Promise((resolve) => {
          timer = setTimeout(resolve, timeoutMs);
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  }
  await new Promise((resolve) => {
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() => requestAnimationFrame(resolve));
    } else {
      setTimeout(resolve, 100);
    }
  });
}

/**
 * 创建浏览器原生打印 / 另存为 PDF 导出器插件
 */
export function createBrowserPrintExporter() {
  return {
    id: "browser",
    export({ event, giftsSubset, partIndex, totalParts, grandTotalAmount, grandTotalGivers }) {
      const activeGifts = giftsSubset.filter((g) => g.data && !g.data.abolished);
      if (activeGifts.length === 0) {
        return Promise.resolve({ ok: false, info: "该部分没有有效的礼金记录。" });
      }

      return new Promise((resolve) => {
        const existing = document.getElementById("print-view");
        if (existing) existing.remove();

        const printView = document.createElement("div");
        printView.id = "print-view";
        printView.className = "absolute top-0 left-[-9999px]";

        const printOptions = mergePrintOptions(event.printOptions);
        const dateInfo = getEventDateInfo(event.startDateTime);
        const itemsPerPage = getItemsPerPage(event);
        const theme = getTheme(event.theme);
        const typeLabel = theme.giftLabel;
        const generatedAt = formatLocalDateTime();

        // 修复旧版模板字符串漏写 "$" 导致 "{partIndex ? ...}" 原样输出的问题
        document.title = `${event.name}礼金记录${partIndex ? `-P${partIndex}` : ""}-${dateInfo.localeDate}`;

        // 1. 封面页
        if (printOptions.printCover) {
          const coverPage = document.createElement("div");
          coverPage.className = "print-page print-cover-page";
          coverPage.innerHTML = `
            <div class="print-cover">
              ${printOptions.showCoverTitle ? `<p>${escapeHtml(event.name)}</p><p>${escapeHtml(dateInfo.formattedDisplay)}</p>` : ""}
              ${printOptions.showCoverTitle && partIndex ? `<p class="absolute top-[25mm] left-[30mm] !text-6xl">P${partIndex}</p>` : ""}
            </div>`;
          printView.appendChild(coverPage);
        }

        // 2. 正文礼簿页（按槽位分页：有礼品占两列，空间不足时跨页拆分并各自显示姓名）
        const layout = buildGiftSlotLayout(activeGifts, itemsPerPage);
        const totalPages = layout.totalPages;
        const partInfo = partIndex ? `( P${partIndex}/P${totalParts} )` : "";
        const remarkDisplay = resolveRemarkDisplay(event.customStyle);

        for (let i = 0; i < totalPages; i++) {
          const pageSlots = layout.pages[i] || [];
          const pageEl = document.createElement("div");
          pageEl.className = "print-page";

          const content = document.createElement("div");
          content.className = "print-book-content";
          content.appendChild(
            buildGiftBookRows({
              slots: pageSlots,
              itemsPerPage,
              typeLabel,
              giftItemLabel: theme.giftItemLabel,
              mode: "print",
              remarkDisplay,
            })
          );
          pageEl.appendChild(content);

          const subtotalCents = pageSlots.reduce((sum, slot) => (slot.kind === "money" ? sum + toCents(slot.data?.amount) : sum), 0);
          const footer = document.createElement("div");
          footer.className = "print-footer";
          footer.innerHTML = `
            <p>生成日期: ${escapeHtml(generatedAt)}</p>
            <p class="print-page-number">第 ${i + 1} / ${totalPages} 页 ${escapeHtml(partInfo)}</p>
            <div class="print-footer-totals">
              <span class="total-amount-print">本页小计: ${escapeHtml(formatCurrency(fromCents(subtotalCents)))}</span>
            </div>`;
          pageEl.appendChild(footer);
          printView.appendChild(pageEl);
        }

        // 3. 备注附录 & 总计页
        if (printOptions.printAppendix) {
          appendAppendixPages(printView, activeGifts, layout.recordSlotStart, itemsPerPage, partIndex, totalParts, generatedAt);
        }
        if (printOptions.printSummary) {
          appendSummaryPage(printView, event, activeGifts, partIndex, grandTotalAmount, grandTotalGivers);
        }

        // 4. 封底页
        if (printOptions.printEndPage) {
          const backPage = document.createElement("div");
          backPage.className = "print-page print-cover-page";
          backPage.innerHTML = `<div class="print-back-cover"></div>`;
          printView.appendChild(backPage);
        }

        document.body.appendChild(printView);
        document.body.classList.add("printing");

        const rootStyle = document.documentElement?.style;
        const assetsToPreload = [extractCssUrl(rootStyle?.getPropertyValue("--custom-bg-image")) || theme.assets.pageBg];
        if (printOptions.printCover) {
          assetsToPreload.push(extractCssUrl(rootStyle?.getPropertyValue("--custom-cover-image")) || theme.assets.coverFront);
        }
        if (printOptions.printEndPage) {
          assetsToPreload.push(theme.assets.coverBack);
        }

        const customStyle = event.customStyle || {};
        const hasCustomNameFont = Boolean(rootStyle?.getPropertyValue("--custom-name-font")?.trim() || resolveFieldFontFamily(customStyle, "name"));
        const hasCustomAmountFont = Boolean(
          rootStyle?.getPropertyValue("--custom-amount-chinese-font")?.trim() || resolveFieldFontFamily(customStyle, "amountChinese")
        );
        const hasCustomTypeFont = Boolean(rootStyle?.getPropertyValue("--custom-type-font")?.trim() || resolveFieldFontFamily(customStyle, "type"));
        const fontsToLoad = [];
        if (!hasCustomNameFont || !hasCustomAmountFont) {
          fontsToLoad.push('400 24px "Ma Shan Zheng"');
        }
        if (!hasCustomTypeFont) {
          fontsToLoad.push('900 24px "Source Han Serif CN Heavy"');
        }

        waitForPrintResources(assetsToPreload, 10000, fontsToLoad).then(() => {
          window.print();
          setTimeout(() => {
            document.body.classList.remove("printing");
            printView.remove();
            document.title = CONFIG.APP_NAME;
            resolve({ ok: true });
          }, 500);
        });
      });
    },
  };
}

import { getTheme } from "../../config/themes.js";
import { getItemsPerPage, mergePrintOptions } from "../../domain/event.js";
import { formatRemarkText, normalizeRemarkData } from "../../domain/remark.js";
import { extractCustomFontNames, resolvePdfStyles, resolveRemarkDisplay } from "../../domain/style.js";
import { getEventDateInfo, sanitizeFilename } from "../../shared/date.js";
import { downloadBlob, revokeObjectUrl } from "../../shared/download.js";
import { amountToChinese } from "../../shared/money.js";
import { GiftRegistryPDF } from "./pdf/generator.js";

/**
 * 创建 PDF-LIB 导出器插件（统一管理临时 Blob URL 释放与字体字节加载）
 * @param {{ assetCache: import("../../infra/imageCache.js").EventAssetCache, localFonts: import("../../infra/localFonts.js").LocalFontsAdapter }} deps
 */
export function createPdfLibExporter({ assetCache, localFonts }) {
  return {
    id: "pdf-lib",
    async export({ event, giftsSubset, partIndex, totalParts, grandTotalAmount, grandTotalGivers }) {
      const tempUrls = [];
      try {
        const theme = getTheme(event.theme);
        const customStyle = event.customStyle || {};
        const giftBookStyles = resolvePdfStyles(event.theme, customStyle);

        let coverImageUrl = theme.assets.coverFront;
        if (event.coverType === "custom") {
          const cached = await assetCache.getCoverUrl(event.id);
          if (cached) {
            tempUrls.push(cached);
            coverImageUrl = cached;
          }
        }

        let bgImageUrl = theme.assets.pageBg;
        const cachedBg = await assetCache.getBackgroundUrl(event.id);
        if (cachedBg) {
          tempUrls.push(cachedBg);
          bgImageUrl = cachedBg;
        }

        // 仅查询一次系统字体列表，直接传递 Uint8Array 字节（无需为字体额外创建 Blob URL）
        const fontNames = extractCustomFontNames(customStyle);
        const [customFontBytes, legacyFallbackBytes] = await Promise.all([
          localFonts.loadFontBytesMap(fontNames),
          !fontNames.fallback && assetCache.getPdfFontBytes ? assetCache.getPdfFontBytes(event.id) : Promise.resolve(null),
        ]);
        const fallbackFontBytes = customFontBytes.fallback || legacyFallbackBytes;

        const dateInfo = getEventDateInfo(event.startDateTime);
        const printOptions = mergePrintOptions(event.printOptions);

        const generator = new GiftRegistryPDF({
          ...printOptions,
          coverImage: coverImageUrl,
          backgroundImage: bgImageUrl,
          backCoverImage: theme.assets.coverBack,
          title: event.name,
          subtitle: dateInfo.formattedDisplay,
          recorder: event.recorder || null,
          giftLabel: theme.giftLabel,
          giftItemLabel: theme.giftItemLabel,
          remarkDisplay: resolveRemarkDisplay(customStyle),
          partIndex,
          totalParts,
          grandTotalAmount,
          grandTotalGivers,
          itemsPerPage: getItemsPerPage(event),
          giftBookStyles,
          customFontBytes,
          fallbackFontBytes,
        });

        const rows = giftsSubset
          .filter((g) => g.data && !g.data.abolished)
          .map(({ data }) => ({
            name: data.name,
            amount: data.amount,
            type: data.type,
            remark: formatRemarkText(data.remarkData) || null,
            remarkData: normalizeRemarkData(data.remarkData),
            abolished: false,
            amountText: amountToChinese(data.amount),
          }));

        if (rows.length === 0) {
          return { ok: false, info: "该部分没有有效的礼金记录。" };
        }

        const pdfBytes = await generator.generate(rows);
        const safeName = sanitizeFilename(event.name, "礼簿");
        const dateStr = dateInfo.localeDate.replace(/\//g, "-");
        const partSuffix = partIndex ? `_Part${partIndex}` : "";
        downloadBlob(new Blob([pdfBytes], { type: "application/pdf" }), `${safeName}_礼金记录_${dateStr}${partSuffix}.pdf`);

        const missing = generator.lastMissingChars || [];
        if (missing.length > 0) {
          const preview = missing.slice(0, 15).join("、") + (missing.length > 15 ? ` 等 ${missing.length} 字` : "");
          return {
            ok: true,
            warning: `PDF 已导出，但以下字符在当前字体中缺失（可能显示为空白）：${preview}。请在「礼簿样式设置」中选择本地字体或设置 PDF 导出缺字兜底字体。`,
          };
        }
        return { ok: true };
      } finally {
        tempUrls.forEach(revokeObjectUrl);
      }
    },
  };
}

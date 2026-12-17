import { REMARK_FIELDS } from "../../config/remarkFields.js";
import { getGuestLevelName } from "../../domain/gift.js";
import { normalizeRemarkData } from "../../domain/remark.js";
import { formatZhDateTime, getEventDateInfo, sanitizeFilename } from "../../shared/date.js";
import { fromCents, toCents } from "../../shared/money.js";

function formatHistoryToString(history) {
  if (!Array.isArray(history) || history.length === 0) return "无修改记录";
  return [...history]
    .reverse()
    .map((record, idx) => `[${idx + 1}] ${formatZhDateTime(record.timestamp)}: ${record.changeLog}`)
    .join("\n");
}

/**
 * 创建 Excel 导出器插件（动态包含 REMARK_FIELDS 配置列，并在存在礼品时附带“礼品清单”工作表）
 */
export function createExcelExporter() {
  return {
    id: "excel",
    export({ event, gifts }) {
      const XLSX = window.XLSX;
      const rows = [];
      const giftSheetRows = [];

      let totalCents = 0;
      let activeCount = 0;
      let abolishedCount = 0;

      for (const record of gifts) {
        const d = record.data;
        if (!d) continue;
        const isAbolished = d.abolished === true;
        const remark = normalizeRemarkData(d.remarkData);
        const timeText = formatZhDateTime(d.timestamp);

        if (!isAbolished && remark.gift) {
          giftSheetRows.push({
            姓名: d.name,
            礼品名称: remark.gift,
            关系: remark.relation || "",
            登记时间: timeText,
          });
        }

        const row = {
          姓名: d.name,
          金额: d.amount,
          收款类型: d.type,
          宾客等级: getGuestLevelName(d.guestLevel),
        };
        for (const field of REMARK_FIELDS) {
          row[field.label] = remark[field.key] || "";
        }
        row["状态"] = isAbolished ? "已作废" : "正常";
        row["作废理由"] = isAbolished ? d.abolishReason || "" : "";
        row["登记时间"] = timeText;
        row["修改日志"] = formatHistoryToString(d.history);
        rows.push(row);

        if (isAbolished) {
          abolishedCount += 1;
        } else {
          activeCount += 1;
          totalCents += toCents(d.amount);
        }
      }

      rows.push({});
      rows.push({
        姓名: "总计",
        金额: fromCents(totalCents),
        收款类型: `有效记录 ${activeCount} 条,作废 ${abolishedCount} 条,共 ${gifts.length} 条`,
      });

      const worksheet = XLSX.utils.json_to_sheet(rows);
      worksheet["!cols"] = [
        { wch: 10 },
        { wch: 12 },
        { wch: 12 },
        { wch: 10 },
        ...REMARK_FIELDS.map((f) => ({ wch: f.excelWidth || 18 })),
        { wch: 10 },
        { wch: 30 },
        { wch: 22 },
        { wch: 60 },
      ];

      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, "礼金明细");

      if (giftSheetRows.length > 0) {
        const giftSheet = XLSX.utils.json_to_sheet(giftSheetRows, {
          header: ["姓名", "礼品名称", "关系", "登记时间"],
        });
        giftSheet["!cols"] = [{ wch: 10 }, { wch: 30 }, { wch: 18 }, { wch: 22 }];
        XLSX.utils.book_append_sheet(workbook, giftSheet, "礼品清单");
      }

      const dateInfo = getEventDateInfo(event.startDateTime);
      const safeName = sanitizeFilename(event.name, "礼簿");
      const safeDate = dateInfo.localeDate.replace(/\//g, "-");
      XLSX.writeFile(workbook, `${safeName}-礼金明细(${safeDate}).xlsx`);
      return { ok: true };
    },
  };
}

import { CONFIG } from "../../config/constants.js";
import { formatRemarkText } from "../../domain/remark.js";
import { createStatsFilterRegistry } from "../../domain/stats.js";
import { formatZhDateTime } from "../../shared/date.js";
import { escapeHtml } from "../../shared/escape.js";
import { formatCurrency } from "../../shared/money.js";

const filterRegistry = createStatsFilterRegistry();

function buildFilterOptionsHtml() {
  const ungrouped = [];
  /** @type {Map<string, Array<any>>} */
  const groups = new Map();

  for (const item of filterRegistry.list()) {
    if (!item.group) {
      ungrouped.push(item);
    } else {
      if (!groups.has(item.group)) groups.set(item.group, []);
      groups.get(item.group).push(item);
    }
  }

  let html = ungrouped.map((f) => `<option value="${escapeHtml(f.id)}">${escapeHtml(f.label)}</option>`).join("");
  for (const [groupLabel, items] of groups.entries()) {
    html += `<optgroup label="${escapeHtml(groupLabel)}">`;
    html += items.map((f) => `<option value="${escapeHtml(f.id)}">${escapeHtml(f.label)}</option>`).join("");
    html += `</optgroup>`;
  }
  return html;
}

/**
 * 打开礼金统计详情弹窗（修复旧版 rowClick 读取错误列导致点击失效的问题）
 */
export async function openStatsModal({ store, giftService, modal, onExportExcel, onSelectGift }) {
  const stats = await giftService.getStatistics();
  const allGifts = store.get("gifts").filter((g) => g.data);

  const byTypeHtml = Object.entries(stats.byType)
    .map(([type, amount]) => `<li class="flex justify-between"><span>${escapeHtml(type)}:</span> <span>${escapeHtml(formatCurrency(amount))}</span></li>`)
    .join("");

  const html = `
    <div class="grid grid-cols-1 md:grid-cols-4 gap-6">
      <div id="grid-container" class="md:col-span-3 relative">
        <div class="w-full sm:w-1/2 flex items-center gap-3 sm:absolute right-0 z-40 mb-2 sm:mb-0">
          <label class="text-sm font-medium text-gray-700 whitespace-nowrap">筛选条件：</label>
          <select id="stats-filter-select" class="w-full p-3 border rounded-lg themed-ring pr-10">
            ${buildFilterOptionsHtml()}
          </select>
        </div>
        <div id="grid-table-container"></div>
      </div>
      <div class="space-y-4">
        <div class="flex justify-between p-3 bg-green-50 border-green-500 rounded-lg">
          <span class="font-bold text-green-800">有效记录人数:</span>
          <span class="font-bold text-green-600">${stats.totalGivers} 人</span>
        </div>
        <div class="flex justify-between p-3 bg-green-50 border-green-500 rounded-lg">
          <span class="font-bold text-green-800">有效总金额:</span>
          <span class="font-bold text-green-600">${escapeHtml(formatCurrency(stats.totalAmount))}</span>
        </div>
        ${
          stats.abolishedCount > 0
            ? `
          <div class="flex justify-between p-3 bg-red-50 border-red-500 rounded-lg">
            <span class="font-bold text-red-800">作废记录:</span>
            <span class="font-bold text-red-600">${stats.abolishedCount} 人</span>
          </div>
          <div class="flex justify-between p-3 bg-red-50 border-red-500 rounded-lg">
            <span class="font-bold text-red-800">作废金额:</span>
            <span class="font-bold text-red-600">${escapeHtml(formatCurrency(stats.abolishedAmount))}</span>
          </div>`
            : ""
        }
        <div class="border-t pt-4 mt-4">
          <h4 class="font-semibold mb-2">按收款方式统计（有效记录）:</h4>
          <ul class="space-y-2">${byTypeHtml}</ul>
        </div>
        <div class="border-t pt-4 mt-4">
          <button type="button" id="export-excel-stats-btn" class="w-full themed-button-primary p-3 rounded-lg flex items-center justify-center gap-2">
            <i class="ri-file-excel-line text-xl"></i>
            <span>导出 Excel</span>
          </button>
        </div>
      </div>
    </div>`;

  let currentGrid = null;
  const destroyGrid = () => {
    if (currentGrid) {
      try {
        currentGrid.destroy();
      } catch {}
      currentGrid = null;
    }
  };

  const { contentEl } = modal.open({
    title: "礼金统计详情",
    content: html,
    size: "lg",
    onCleanup: destroyGrid,
    actions: [{ text: "关闭", className: "themed-button-secondary border px-4 py-2 rounded", role: "secondary" }],
  });

  const tableContainer = contentEl.querySelector("#grid-table-container");
  const filterSelect = contentEl.querySelector("#stats-filter-select");
  const exportBtn = contentEl.querySelector("#export-excel-stats-btn");

  const renderGrid = (giftsToShow) => {
    const tableData = giftsToShow.map((g) => [
      g.id,
      g.data.name,
      g.data.amount,
      formatRemarkText(g.data.remarkData, " / ") || "无",
      g.data.type,
      formatZhDateTime(g.data.timestamp),
      g.data.abolished ? "已作废" : "正常",
    ]);

    const shouldPaginate = giftsToShow.length > CONFIG.PRINT_SPLIT_THRESHOLD;
    const gridConfig = {
      columns: [
        { id: "id", name: "ID", hidden: true },
        "姓名",
        "金额 (元)",
        "备注",
        "收款类型",
        "录入时间",
        "状态",
      ],
      data: tableData,
      search: true,
      sort: true,
      fixedHeader: true,
      width: "100%",
      height: "62vh",
      pagination: shouldPaginate ? { enabled: true, limit: CONFIG.GRID_PAGE_LIMIT, summary: true } : false,
      language: {
        search: { placeholder: "搜索..." },
        pagination: { previous: "上一页", next: "下一页", showing: "显示", results: () => "条结果", to: "到", of: "共" },
        loading: "加载中...",
        noRecordsFound: "未找到匹配的记录",
        error: "获取数据时发生错误",
      },
      style: {
        th: { "background-color": "var(--primary-color)", color: "#fff" },
        td: { cursor: "pointer" },
      },
    };

    destroyGrid();
    tableContainer.innerHTML = "";
    currentGrid = new window.gridjs.Grid(gridConfig);
    currentGrid.render(tableContainer);

    currentGrid.on("rowClick", (...args) => {
      const row = args.length > 1 ? args[1] : args[0];
      const clickedId = row?.cells?.[0]?.data;
      let targetIndex = -1;
      if (clickedId !== undefined && clickedId !== null) {
        targetIndex = store.get("gifts").findIndex((g) => g.id === clickedId);
      }
      if (targetIndex === -1 && row?.cells?.length >= 6) {
        const clickedName = row.cells[0]?.data;
        const clickedTime = row.cells[4]?.data;
        targetIndex = store
          .get("gifts")
          .findIndex((g) => g.data?.name === clickedName && formatZhDateTime(g.data.timestamp) === clickedTime);
      }
      if (targetIndex !== -1) {
        onSelectGift(targetIndex);
      }
    });
  };

  renderGrid(allGifts);

  filterSelect.addEventListener("change", () => {
    const filter = filterRegistry.get(filterSelect.value) || filterRegistry.get("all");
    renderGrid(filter.apply(allGifts));
  });

  exportBtn.addEventListener("click", () => onExportExcel());
}

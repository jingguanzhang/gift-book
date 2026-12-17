import { CONFIG } from "../../config/constants.js";
import { APP_EVENTS } from "../../core/eventBus.js";
import { getEffectiveGuestLevel, guestLevelToRank, rankToGuestLevel } from "../../domain/gift.js";
import { formatRemarkText } from "../../domain/remark.js";
import { createStatsFilterRegistry, filterAndSortStatsGifts, STATS_SORT_OPTIONS } from "../../domain/stats.js";
import { formatZhDateTime } from "../../shared/date.js";
import { escapeHtml } from "../../shared/escape.js";
import { formatCurrency } from "../../shared/money.js";

const filterRegistry = createStatsFilterRegistry();
const MAX_RANK = CONFIG.GUEST_LEVELS.length - 1;

function buildFilterOptionsHtml(selectedId) {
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

  const renderOpt = (f) =>
    `<option value="${escapeHtml(f.id)}" ${f.id === selectedId ? "selected" : ""}>${escapeHtml(f.label)}</option>`;

  let html = ungrouped.map(renderOpt).join("");
  for (const [groupLabel, items] of groups.entries()) {
    html += `<optgroup label="${escapeHtml(groupLabel)}">${items.map(renderOpt).join("")}</optgroup>`;
  }
  return html;
}

function buildSortOptionsHtml(selectedId) {
  return STATS_SORT_OPTIONS.map(
    (opt) => `<option value="${escapeHtml(opt.id)}" ${opt.id === selectedId ? "selected" : ""}>${escapeHtml(opt.label)}</option>`
  ).join("");
}

/**
 * 打开礼金统计详情弹窗（全屏宽高、行内排序输入与 guest-level-select 联动、排序下拉框/优先姓氏与按当前规则导出 PDF）
 */
export async function openStatsModal({
  store,
  giftService,
  modal,
  bus = null,
  notify = null,
  initialState = null,
  onExportExcel,
  onExportPdf = null,
  onSelectGift,
}) {
  const stats = await giftService.getStatistics();
  const state = {
    filterId: initialState?.filterId && filterRegistry.has(initialState.filterId) ? initialState.filterId : "all",
    sortBy: STATS_SORT_OPTIONS.some((o) => o.id === initialState?.sortBy) ? initialState.sortBy : "default",
    surnames: typeof initialState?.surnames === "string" ? initialState.surnames : "",
    keyword: typeof initialState?.keyword === "string" ? initialState.keyword : "",
  };

  const byTypeHtml = Object.entries(stats.byType)
    .map(([type, amount]) => `<li class="flex justify-between"><span>${escapeHtml(type)}:</span> <span>${escapeHtml(formatCurrency(amount))}</span></li>`)
    .join("");

  const html = `
    <div class="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_280px] gap-4 h-full min-h-0">
      <div id="grid-container" class="flex flex-col min-h-0 h-full">
        <div class="flex flex-wrap items-center gap-2.5 mb-2 shrink-0">
          <input
            type="search"
            id="stats-search-input"
            data-ignore-modal-enter
            class="w-48 sm:w-56 px-3 py-2 text-sm border rounded-lg themed-ring"
            placeholder="搜索姓名/金额/备注..."
            value="${escapeHtml(state.keyword)}"
          />
          <div class="flex items-center gap-1.5">
            <label for="stats-filter-select" class="text-sm font-medium text-gray-700 whitespace-nowrap">筛选：</label>
            <select id="stats-filter-select" class="px-3 py-2 text-sm border rounded-lg themed-ring bg-white">
              ${buildFilterOptionsHtml(state.filterId)}
            </select>
          </div>
          <div class="flex items-center gap-1.5">
            <label for="stats-sort-select" class="text-sm font-medium text-gray-700 whitespace-nowrap">排序：</label>
            <select id="stats-sort-select" class="px-3 py-2 text-sm border rounded-lg themed-ring bg-white">
              ${buildSortOptionsHtml(state.sortBy)}
            </select>
          </div>
          <input
            type="text"
            id="stats-surname-input"
            data-ignore-modal-enter
            class="w-56 sm:w-64 px-3 py-2 text-sm border rounded-lg themed-ring ${state.sortBy === "surname" ? "" : "hidden"}"
            placeholder="优先姓氏，逗号分隔如：张,李"
            value="${escapeHtml(state.surnames)}"
          />
          <span id="stats-list-count" class="text-xs text-gray-500 ml-auto whitespace-nowrap"></span>
        </div>
        <div id="grid-table-container" class="flex-1 min-h-0"></div>
      </div>
      <div class="flex flex-col gap-3 lg:overflow-y-auto lg:pr-1 min-h-0">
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
        <div class="border-t pt-3 mt-1">
          <h4 class="font-semibold mb-2">按收款方式统计（有效记录）:</h4>
          <ul class="space-y-2">${byTypeHtml}</ul>
        </div>
        <div class="border-t pt-4 mt-auto space-y-2.5">
          <button type="button" id="export-excel-stats-btn" class="w-full themed-button-primary p-3 rounded-lg flex items-center justify-center gap-2">
            <i class="ri-file-excel-line text-xl"></i>
            <span>导出 Excel</span>
          </button>
          <button type="button" id="export-pdf-stats-btn" class="w-full themed-button-secondary border p-3 rounded-lg flex items-center justify-center gap-2">
            <i class="ri-printer-line text-xl"></i>
            <span>按当前规则导出 PDF</span>
          </button>
        </div>
      </div>
    </div>`;

  let currentGrid = null;
  let isActive = true;
  let closedByUser = false;
  let debounceTimer = null;
  let pendingCommit = null;
  let unsubExportState = null;

  const destroyGrid = () => {
    if (currentGrid) {
      try {
        currentGrid.destroy();
      } catch {}
      currentGrid = null;
    }
  };

  const cleanup = () => {
    isActive = false;
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    unsubExportState?.();
    unsubExportState = null;
    destroyGrid();
  };

  const { contentEl } = modal.open({
    title: "礼金统计详情",
    content: html,
    size: "full",
    focusPrimary: false,
    onDismiss: () => {
      closedByUser = true;
    },
    onCleanup: cleanup,
    actions: [
      {
        text: "关闭",
        className: "themed-button-secondary border px-4 py-2 rounded",
        role: "secondary",
        handler: () => {
          closedByUser = true;
        },
      },
    ],
  });

  const tableContainer = contentEl.querySelector("#grid-table-container");
  const searchInput = contentEl.querySelector("#stats-search-input");
  const filterSelect = contentEl.querySelector("#stats-filter-select");
  const sortSelect = contentEl.querySelector("#stats-sort-select");
  const surnameInput = contentEl.querySelector("#stats-surname-input");
  const listCountEl = contentEl.querySelector("#stats-list-count");
  const exportExcelBtn = contentEl.querySelector("#export-excel-stats-btn");
  const exportPdfBtn = contentEl.querySelector("#export-pdf-stats-btn");
  const exportPdfDefaultHtml = exportPdfBtn.innerHTML;

  const syncExportPdfBtn = (exporting, engineId) => {
    exportPdfBtn.disabled = Boolean(exporting);
    if (exporting && engineId === "pdf-lib") {
      exportPdfBtn.innerHTML = '<i class="ri-loader-4-line animate-spin text-xl"></i><span>正在生成...</span>';
    } else if (!exporting) {
      exportPdfBtn.innerHTML = exportPdfDefaultHtml;
    }
  };
  syncExportPdfBtn(store.get("isExporting"), null);
  if (bus) {
    unsubExportState = bus.on(APP_EVENTS.EXPORT_STATE_CHANGED, ({ exporting, engineId }) => {
      syncExportPdfBtn(exporting, engineId);
    });
  }

  const getAllDecryptedGifts = () => store.get("gifts").filter((g) => g.data);
  const getCurrentGifts = () => filterAndSortStatsGifts(getAllDecryptedGifts(), state, filterRegistry);

  const reopenSelf = () =>
    openStatsModal({
      store,
      giftService,
      modal,
      bus,
      notify,
      initialState: { ...state },
      onExportExcel,
      onExportPdf,
      onSelectGift,
    });

  const commitRank = (giftId, inputEl, savedVal) => {
    const raw = String(inputEl.value || "").trim();
    if (raw === savedVal) return;

    const parsed = rankToGuestLevel(raw);
    if (!parsed.valid) {
      notify?.(`排序需为 1-${MAX_RANK} 的整数，留空表示普宾。`, "error");
      inputEl.value = savedVal;
      return;
    }

    const gifts = store.get("gifts");
    const giftIndex = gifts.findIndex((g) => g.id === giftId);
    if (giftIndex === -1) {
      inputEl.value = savedVal;
      return;
    }

    const run = (async () => {
      inputEl.disabled = true;
      const res = await giftService.updateGuestLevel(giftIndex, parsed.level);
      if (!isActive) {
        // 未免密时密码弹窗会临时替换当前统计弹窗，校验结束后按原筛选/排序状态恢复（用户主动关闭时不恢复）
        if (res.ok && !res.unchanged) notify?.(`宾客等级已更新为 "${res.newLevelName}"。`, "success");
        else if (res.error) notify?.(res.error, "error");
        if (!closedByUser) await reopenSelf();
        return;
      }

      inputEl.disabled = false;
      if (res.ok && !res.unchanged) {
        notify?.(`宾客等级已更新为 "${res.newLevelName}"。`, "success");
        renderCurrent();
      } else if (res.ok && res.unchanged) {
        inputEl.value = savedVal;
      } else {
        if (res.error) notify?.(res.error, "error");
        inputEl.value = savedVal;
      }
    })();

    pendingCommit = run.finally(() => {
      if (pendingCommit === run) pendingCommit = null;
    });
  };

  let currentDisplayedGifts = [];

  const renderGrid = (giftsToShow) => {
    currentDisplayedGifts = giftsToShow;
    const totalCount = getAllDecryptedGifts().length;
    if (listCountEl) {
      listCountEl.textContent = giftsToShow.length === totalCount ? `共 ${totalCount} 条` : `显示 ${giftsToShow.length} / ${totalCount} 条`;
    }

    const giftById = new Map(giftsToShow.map((g) => [g.id, g]));
    const tableData = giftsToShow.map((g) => [
      g.id,
      guestLevelToRank(getEffectiveGuestLevel(g)),
      g.data.name,
      g.data.amount,
      formatRemarkText(g.data.remarkData, " / ") || "无",
      g.data.type,
      formatZhDateTime(g.data.timestamp),
      g.data.abolished ? "已作废" : "正常",
    ]);

    const { h } = window.gridjs;
    const shouldPaginate = giftsToShow.length > CONFIG.PRINT_SPLIT_THRESHOLD;
    const gridConfig = {
      columns: [
        { id: "id", name: "ID", hidden: true },
        {
          id: "rank",
          name: "排序",
          width: "84px",
          sort: {
            compare: (a, b) => {
              const va = a ?? Number.MAX_SAFE_INTEGER;
              const vb = b ?? Number.MAX_SAFE_INTEGER;
              return va === vb ? 0 : va > vb ? 1 : -1;
            },
          },
          formatter: (cell, row) => {
            const giftId = row.cells[0]?.data;
            const record = giftById.get(giftId);
            const isAbolished = record?.data?.abolished === true;
            const savedVal = cell !== null && cell !== undefined ? String(cell) : "";
            return h("input", {
              key: `${giftId}-${savedVal}-${isAbolished ? 1 : 0}`,
              type: "text",
              inputMode: "numeric",
              maxLength: 3,
              className: "stats-rank-input themed-ring",
              "data-ignore-modal-enter": "",
              defaultValue: savedVal,
              placeholder: isAbolished ? "-" : "普宾",
              disabled: isAbolished,
              title: isAbolished ? "已作废记录不可调整排序" : `输入 1-${MAX_RANK}（对应排序1~排序${MAX_RANK}），留空为普宾`,
              onClick: (e) => e.stopPropagation(),
              onInput: (e) => {
                const cleaned = e.target.value.replace(/\D+/g, "");
                if (cleaned !== e.target.value) e.target.value = cleaned;
              },
              onKeyDown: (e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  e.stopPropagation();
                  e.target.blur();
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  e.stopPropagation();
                  e.target.value = savedVal;
                  e.target.blur();
                }
              },
              onBlur: (e) => {
                if (!isAbolished) commitRank(giftId, e.target, savedVal);
              },
            });
          },
        },
        "姓名",
        "金额 (元)",
        "备注",
        "收款类型",
        "录入时间",
        "状态",
      ],
      data: tableData,
      search: false,
      sort: true,
      fixedHeader: true,
      width: "100%",
      height: "100%",
      pagination: shouldPaginate ? { enabled: true, limit: CONFIG.GRID_PAGE_LIMIT, summary: true } : false,
      language: {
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
      const event = args.length > 1 ? args[0] : null;
      const row = args.length > 1 ? args[1] : args[0];
      if (event?.target?.closest?.(".stats-rank-input, td[data-column-id='rank']")) {
        return;
      }
      const clickedId = row?.cells?.[0]?.data;
      let targetIndex = -1;
      if (clickedId !== undefined && clickedId !== null) {
        targetIndex = store.get("gifts").findIndex((g) => g.id === clickedId);
      }
      if (targetIndex === -1 && row?.cells?.length >= 8) {
        const clickedName = row.cells[2]?.data;
        const clickedTime = row.cells[6]?.data;
        targetIndex = store
          .get("gifts")
          .findIndex((g) => g.data?.name === clickedName && formatZhDateTime(g.data.timestamp) === clickedTime);
      }
      if (targetIndex !== -1) {
        onSelectGift(targetIndex, { ...state });
      }
    });
  };

  const renderCurrent = () => {
    renderGrid(getCurrentGifts());
  };

  const scheduleRender = () => {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      if (isActive) renderCurrent();
    }, 120);
  };

  renderCurrent();

  filterSelect.addEventListener("change", () => {
    state.filterId = filterSelect.value;
    renderCurrent();
  });

  sortSelect.addEventListener("change", () => {
    state.sortBy = sortSelect.value;
    const isSurname = state.sortBy === "surname";
    surnameInput.classList.toggle("hidden", !isSurname);
    renderCurrent();
    if (isSurname) surnameInput.focus();
  });

  surnameInput.addEventListener("input", () => {
    state.surnames = surnameInput.value;
    scheduleRender();
  });

  searchInput.addEventListener("input", () => {
    state.keyword = searchInput.value;
    scheduleRender();
  });

  exportExcelBtn.addEventListener("click", () => onExportExcel());

  exportPdfBtn.addEventListener("click", async () => {
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
      state.surnames = surnameInput.value;
      state.keyword = searchInput.value;
      renderCurrent();
    }
    if (pendingCommit) {
      await pendingCommit;
      if (!isActive) return;
      renderCurrent();
    }
    const orderedGifts = currentDisplayedGifts.slice();
    await onExportPdf?.(orderedGifts);
  });
}

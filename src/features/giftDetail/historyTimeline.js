import { getGuestLevelName } from "../../domain/gift.js";
import { formatRemarkText } from "../../domain/remark.js";
import { formatZhDateTime } from "../../shared/date.js";
import { escapeHtml } from "../../shared/escape.js";
import { formatCurrency } from "../../shared/money.js";

/**
 * 构建礼金变更历史时间线 HTML（全部字段经 HTML 转义）
 * @param {Array<object>} history
 * @param {object} currentGiftData
 */
export function buildTimelineHtml(history, currentGiftData) {
  const reversed = [...history].reverse();
  const items = reversed
    .map((record, idx) => {
      const originalIdx = history.length - 1 - idx;
      const isOriginal = idx === reversed.length - 1;
      const btn = isOriginal
        ? `<button type="button" class="btn-view-original mt-2 text-xs bg-gray-200 hover:bg-gray-300 px-2 py-1 rounded text-gray-700" data-history-index="0">查看最原始记录</button>`
        : `<button type="button" class="btn-view-snapshot mt-2 text-xs text-blue-500 hover:underline" data-history-index="${originalIdx}">查看此版本快照</button>`;

      return `
        <li class="relative pl-6 pb-4">
          <div class="absolute w-3 h-3 bg-gray-400 rounded-full -left-[7px] top-1 border-2 border-white"></div>
          <div class="text-sm text-gray-500">${escapeHtml(formatZhDateTime(record.timestamp))}</div>
          <div class="font-medium text-gray-800 mt-1">${escapeHtml(record.changeLog)}</div>
          ${btn}
        </li>`;
    })
    .join("");

  return `
    <ul class="space-y-4 border-l-2 border-gray-300 ml-2">
      <li class="relative pl-6 pb-4">
        <div class="absolute w-3 h-3 bg-green-500 rounded-full -left-[7px] top-1 border-2 border-white"></div>
        <div class="text-sm text-gray-500">当前状态 (${escapeHtml(formatZhDateTime(currentGiftData.timestamp))})</div>
      </li>
      ${items}
    </ul>`;
}

/**
 * 绑定时间线快照查看按钮
 * @param {{ container: HTMLElement, history: Array<object>, modal: import("../../ui/modal.js").ModalManager, onBack: () => void }} options
 */
export function bindTimelineEvents({ container, history, modal, onBack }) {
  container.querySelectorAll(".btn-view-original, .btn-view-snapshot").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = parseInt(btn.dataset.historyIndex, 10);
      const entry = history[idx];
      if (!entry?.snapshot) return;
      const snap = entry.snapshot;
      const remarkDisplay = formatRemarkText(snap.remarkData) || "无";

      const content = `
        <div class="space-y-2 p-4 bg-gray-100 rounded text-left">
          <p><strong>姓名:</strong> ${escapeHtml(snap.name)}</p>
          <p><strong>金额:</strong> ${escapeHtml(formatCurrency(snap.amount))} (${escapeHtml(snap.type)})</p>
          <p><strong>宾客等级:</strong> ${escapeHtml(getGuestLevelName(snap.guestLevel))}</p>
          <p><strong>备注:</strong> ${escapeHtml(remarkDisplay)}</p>
          <p class="text-xs text-gray-500 border-t pt-2 mt-2">此记录于 ${escapeHtml(formatZhDateTime(entry.timestamp))} 被修改存档。</p>
        </div>`;

      modal.open({
        title: "历史记录快照",
        content,
        size: "sm",
        // 右上角关闭应返回详情页而非连同详情/统计一并关闭（与底部「返回详情」一致）
        onDismiss: onBack,
        actions: [
          {
            text: "返回详情",
            className: "themed-button-secondary border px-4 py-2 rounded",
            keepOpen: true,
            handler: onBack,
          },
        ],
      });
    });
  });
}

import { getCorrectionQuota } from "../../domain/audit.js";
import { getGuestLevelOptions } from "../../domain/gift.js";
import { formatZhDateTime } from "../../shared/date.js";
import { escapeHtml } from "../../shared/escape.js";
import { formatCurrency } from "../../shared/money.js";
import { buildRemarkDetailsHtml } from "../../ui/remarkForm.js";
import { bindTimelineEvents, buildTimelineHtml } from "./historyTimeline.js";
import { openAbolishGiftFlow, openEditRemarksModal, startInlineAmountEdit, startInlineNameEdit } from "./inlineEditors.js";

/**
 * 打开礼金详情弹窗（含等级调整、行内编辑、作废及历史时间线）
 * @param {{
 *   giftIndex: number,
 *   fromStats?: boolean,
 *   store: import("../../core/store.js").Store,
 *   giftService: import("../../services/giftService.js").GiftService,
 *   modal: import("../../ui/modal.js").ModalManager,
 *   notify: (msg: string, type?: "info"|"success"|"error") => void,
 *   onReturnStats?: () => void,
 * }} options
 */
export function openGiftDetailModal({ giftIndex, fromStats = false, store, giftService, modal, notify, onReturnStats }) {
  const record = store.get("gifts")[giftIndex];
  if (!record?.data) return;

  const g = record.data;
  const hasHistory = Array.isArray(g.history) && g.history.length > 0;
  const isAbolished = g.abolished === true;
  const quota = getCorrectionQuota(g);
  const currentLevel = g.guestLevel !== undefined ? g.guestLevel : 0;

  const reopen = (idx = giftIndex) =>
    openGiftDetailModal({ giftIndex: idx, fromStats, store, giftService, modal, notify, onReturnStats });

  const levelOptionsHtml = getGuestLevelOptions()
    .map(({ label, value }) => `<option value="${value}" ${value === currentLevel ? "selected" : ""}>${escapeHtml(label)}</option>`)
    .join("");

  const correctNameBtn = !isAbolished
    ? `<button type="button" id="btn-correct-name" class="text-sm text-blue-600 hover:underline px-2 py-1 ${quota.canCorrectName ? "" : "opacity-50 cursor-not-allowed"}" ${
        quota.canCorrectName ? "" : 'disabled title="姓名纠错次数已达上限"'
      }>纠错</button>`
    : "";

  const modifyAmountBtn = !isAbolished
    ? `<button type="button" id="btn-modify-amount" class="text-sm text-blue-600 hover:underline px-2 py-1 ${quota.canModifyAmount ? "" : "opacity-50 cursor-not-allowed"}" ${
        quota.canModifyAmount ? "" : 'disabled title="金额已修改，无法再次调整"'
      }>修改</button>`
    : "";

  const detailsHtml = `
    <div class="space-y-4 text-left h-full flex flex-col" id="current-details-container">
      <div class="flex justify-between items-center border-b pb-2 mb-2">
        <h4 class="font-bold text-lg">当前记录信息</h4>
      </div>
      ${
        isAbolished
          ? `
        <div class="p-3 bg-red-50 border-red-500 text-red-800 rounded">
          <p class="font-bold flex items-center"><i class="ri-error-warning-line mr-2"></i>此记录已作废。</p>
          <p class="text-sm mt-1"><strong>作废理由：</strong>${escapeHtml(g.abolishReason || "无")}</p>
          <p class="text-xs text-gray-600 mt-1">作废时间：${escapeHtml(formatZhDateTime(g.abolishTime))}</p>
        </div>`
          : ""
      }
      <div id="name-display-area" class="flex justify-between items-center p-2 hover:bg-gray-50 rounded ${isAbolished ? "opacity-60" : ""}">
        <div class="flex items-center gap-3 flex-wrap">
          <div><strong>姓名:</strong> <span class="text-lg ml-2">${escapeHtml(g.name)}</span></div>
          ${
            !isAbolished
              ? `<select id="guest-level-select" class="text-sm px-3 py-1.5 border border-gray-300 rounded-md bg-white themed-ring cursor-pointer">${levelOptionsHtml}</select>`
              : ""
          }
        </div>
        ${correctNameBtn}
      </div>
      <div id="amount-display-area" class="flex justify-between items-center p-2 hover:bg-gray-50 rounded ${isAbolished ? "opacity-60" : ""}">
        <div>
          <p><strong>金额:</strong> <span class="font-bold themed-text text-lg ml-2 ${isAbolished ? "line-through" : ""}">${escapeHtml(formatCurrency(g.amount))}</span></p>
          <p class="text-sm text-gray-500 mt-1"><strong>类型:</strong> ${escapeHtml(g.type)}</p>
        </div>
        ${modifyAmountBtn}
      </div>
      <div id="remarks-display-area" class="p-2 hover:bg-gray-50 rounded ${isAbolished ? "opacity-60" : ""}">
        <div class="flex justify-between items-start">
          <strong>备注:</strong>
          ${!isAbolished ? '<button type="button" id="btn-edit-remarks" class="text-sm text-blue-600 hover:underline px-2 py-1">修改</button>' : ""}
        </div>
        <div class="mt-1 text-gray-700 space-y-1">${buildRemarkDetailsHtml(g.remarkData)}</div>
      </div>
      <div class="text-sm text-gray-400 border-t pt-2 mt-auto">
        录入/修改时间: ${escapeHtml(formatZhDateTime(g.timestamp))}
      </div>
    </div>`;

  const bodyHtml = hasHistory
    ? `
      <div class="grid grid-cols-1 md:grid-cols-6 gap-6 h-[60vh]">
        <div class="md:col-span-3 border-r pr-4 overflow-y-auto">${detailsHtml}</div>
        <div class="md:col-span-3 pl-2 bg-gray-50 rounded-lg p-4 overflow-y-auto">
          <h4 class="font-bold text-lg border-b pb-2 mb-4">历史修改痕迹</h4>
          ${buildTimelineHtml(g.history, g)}
        </div>
      </div>`
    : detailsHtml;

  const actions = fromStats
    ? [
        {
          text: "返回统计",
          className: "themed-button-secondary border px-4 py-2 rounded",
          role: "secondary",
          keepOpen: true,
          handler: () => onReturnStats?.(),
        },
      ]
    : [
        ...(!isAbolished
          ? [
              {
                text: "作废此记录",
                icon: "ri-delete-bin-line mr-1",
                className: "themed-button-secondary border px-4 py-2 rounded mr-auto",
                role: "action",
                keepOpen: true,
                handler: () => openAbolishGiftFlow({ giftIndex, giftData: g, giftService, modal, notify }),
              },
            ]
          : []),
        { text: "关闭", className: "themed-button-secondary border px-4 py-2 rounded", role: "secondary" },
      ];

  const { contentEl } = modal.open({
    title: `${g.name} 的礼金详情`,
    subtitle: hasHistory ? "（警告：此宾客数据存在修改，请自行验证数据真实性！）" : "",
    content: bodyHtml,
    size: hasHistory ? "lg" : "sm",
    focusPrimary: false,
    // 从统计打开时，右上角关闭（ModalManager.dismiss）应返回统计弹窗而非直接关闭全部；
    // 底部「返回统计」按钮走 keepOpen 回调，两条路径共用 onReturnStats、互不重复触发
    onDismiss: fromStats ? () => onReturnStats?.() : undefined,
    actions,
  });

  const btnName = contentEl.querySelector("#btn-correct-name");
  if (btnName && !btnName.disabled) {
    btnName.addEventListener("click", () =>
      startInlineNameEdit({ container: contentEl, giftIndex, giftData: g, giftService, modal, notify, onDone: () => reopen() })
    );
  }

  const btnAmount = contentEl.querySelector("#btn-modify-amount");
  if (btnAmount && !btnAmount.disabled) {
    btnAmount.addEventListener("click", () =>
      startInlineAmountEdit({ container: contentEl, giftIndex, giftData: g, giftService, modal, notify, onDone: () => reopen() })
    );
  }

  const btnRemarks = contentEl.querySelector("#btn-edit-remarks");
  btnRemarks?.addEventListener("click", () =>
    openEditRemarksModal({ giftIndex, giftData: g, giftService, modal, notify, onBack: () => reopen() })
  );

  const levelSelect = contentEl.querySelector("#guest-level-select");
  levelSelect?.addEventListener("change", async () => {
    const newLevel = parseInt(levelSelect.value, 10);
    const res = await giftService.updateGuestLevel(giftIndex, newLevel);
    if (res.ok && !res.unchanged) {
      notify(`宾客等级已更新为 "${res.newLevelName}"。`, "success");
      reopen(res.newIndex);
    } else if (res.cancelled) {
      reopen();
    } else if (res.error) {
      notify(res.error, "error");
      reopen();
    }
  });

  if (hasHistory) {
    bindTimelineEvents({ container: contentEl, history: g.history, modal, onBack: () => reopen() });
  }
}

import { PDF_ENGINES } from "../../config/constants.js";
import { mergePrintOptions } from "../../domain/event.js";
import { isMobile } from "../../shared/env.js";
import { escapeHtml } from "../../shared/escape.js";

/**
 * 首次打印初始化弹窗（确认记账人、PDF 渲染引擎及附页开关）
 * @returns {Promise<boolean>}
 */
export function openPrintInitModal({ store, exportService, modal, notify }) {
  const event = store.get("currentEvent");
  if (!event) return Promise.resolve(false);

  const mobile = isMobile();
  const currentOptions = mergePrintOptions(event.printOptions);
  const currentEngine = currentOptions.pdfEngine || "browser";

  const engineHtml = mobile
    ? `<p class="text-sm text-gray-600 bg-red-50 border border-red-200 rounded p-3">检测到移动端环境，系统将自动使用 <strong>PDF-LIB</strong> 引擎导出。</p>`
    : `<div class="space-y-2">${PDF_ENGINES.map(
        (eng) => `
          <label class="flex items-center gap-2 cursor-pointer">
            <input type="radio" name="print-engine-select" value="${escapeHtml(eng.id)}" class="themed-text-radio themed-ring" ${eng.id === currentEngine ? "checked" : ""}>
            <span class="text-sm">${escapeHtml(eng.label)}</span>
          </label>`
      ).join("")}</div>`;

  const content = `
    <div class="space-y-5 text-left">
      <p class="text-sm text-gray-600">首次打印前建议补充关键信息，后续可在“设置事项”中继续修改。</p>
      <div>
        <label class="block text-sm font-medium text-gray-700 mb-1">记账人 <span class="text-xs text-red-400">(建议填写，非必填)</span></label>
        <input id="print-first-recorder" type="text" class="w-full p-2 border rounded themed-ring" maxlength="30" value="${escapeHtml(event.recorder || "")}" placeholder="示例：王五">
      </div>
      <div>
        <span class="block text-sm font-medium text-gray-700 mb-1">PDF渲染方式</span>
        ${engineHtml}
        <p class="text-xs text-gray-500 mt-1.5">提示：使用“浏览器另存为PDF”时，请在打印弹窗中勾选“背景图形”以显示礼簿背景。</p>
        <div class="mt-3 space-y-2">
          <span class="block text-sm font-medium text-gray-700 mb-1">礼簿附页选项</span>
          <div class="flex gap-2 text-sm flex-wrap text-gray-700">
            <label class="flex items-center gap-2"><input id="print-init-cover" type="checkbox" class="w-4 h-4 themed-ring rounded" ${currentOptions.printCover ? "checked" : ""}><span>封面</span></label>
            <label class="flex items-center gap-2"><input id="print-init-show-cover-title" type="checkbox" class="w-4 h-4 themed-ring rounded" ${currentOptions.showCoverTitle ? "checked" : ""}><span>封面标题</span></label>
            <label class="flex items-center gap-2"><input id="print-init-appendix" type="checkbox" class="w-4 h-4 themed-ring rounded" ${currentOptions.printAppendix ? "checked" : ""}><span>备注附录</span></label>
            <label class="flex items-center gap-2"><input id="print-init-summary" type="checkbox" class="w-4 h-4 themed-ring rounded" ${currentOptions.printSummary ? "checked" : ""}><span>总计页</span></label>
            <label class="flex items-center gap-2"><input id="print-init-end-page" type="checkbox" class="w-4 h-4 themed-ring rounded" ${currentOptions.printEndPage ? "checked" : ""}><span>封底</span></label>
          </div>
        </div>
        <p class="text-xs text-gray-400 mt-2">可在“设置事项”中再次调整。</p>
      </div>
    </div>`;

  return new Promise((resolve) => {
    let settled = false;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };

    const { contentEl } = modal.open({
      title: "打印初始化",
      content,
      size: "sm",
      onDismiss: () => finish(false),
      actions: [
        { text: "取消", className: "themed-button-secondary border px-4 py-2 rounded", role: "secondary", handler: () => finish(false) },
        {
          text: "确认并继续",
          className: "themed-button-primary px-4 py-2 rounded",
          role: "primary",
          keepOpen: true,
          handler: async () => {
            const selectedEngine = mobile ? "pdf-lib" : contentEl.querySelector('input[name="print-engine-select"]:checked')?.value || "browser";
            const res = await exportService.savePrintSetup({
              recorder: contentEl.querySelector("#print-first-recorder")?.value || "",
              printOptions: {
                pdfEngine: selectedEngine,
                printCover: contentEl.querySelector("#print-init-cover").checked,
                showCoverTitle: contentEl.querySelector("#print-init-show-cover-title").checked,
                printAppendix: contentEl.querySelector("#print-init-appendix").checked,
                printSummary: contentEl.querySelector("#print-init-summary").checked,
                printEndPage: contentEl.querySelector("#print-init-end-page").checked,
              },
            });
            if (res.ok) {
              modal.close();
              finish(true);
            } else {
              notify(res.error || "保存打印配置失败，请重试。", "error");
              finish(false);
            }
          },
        },
      ],
    });
  });
}

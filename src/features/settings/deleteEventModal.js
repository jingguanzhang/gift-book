/**
 * 删除当前事项流程（存在礼金记录时强制先导出 Excel 并勾选确认）
 */
export async function openDeleteEventFlow({ store, eventService, modal, notify, onExportExcel, onDeleted }) {
  const event = store.get("currentEvent");
  if (!event) return;

  const giftsCount = store.get("gifts").length;

  if (giftsCount === 0) {
    const res = await eventService.deleteCurrentEvent({
      message: `此操作将永久删除事项 "${event.name}"，无法恢复。请输入管理密码以确认：`,
      forceVerify: false,
    });
    if (res.ok) {
      notify(`事项 "${res.eventName}" 已被成功删除。`, "success");
      onDeleted();
    } else if (res.error) {
      notify(res.error, "error");
    }
    return;
  }

  const content = `
    <div class="text-left space-y-3">
      <p class="font-semibold text-gray-800">为了确保您的数据安全，删除事项前必须先导出Excel备份。</p>
      <ol class="list-decimal pl-5 text-sm text-gray-700 space-y-1">
        <li>点击下方“导出Excel备份”按钮，下载并保存到您的电脑。</li>
        <li>确认已成功导出后，勾选“我已成功导出Excel备份”。</li>
        <li>系统会要求输入管理密码后才会执行删除。</li>
      </ol>
      <label class="flex items-center mt-4 p-3 bg-gray-50 rounded-lg border border-gray-200 cursor-pointer hover:bg-gray-100">
        <input id="confirm-exported" type="checkbox" class="w-4 h-4 text-red-600 bg-gray-100 border-gray-300 rounded">
        <span class="ml-3 text-sm font-medium text-gray-900">我已成功导出Excel备份</span>
      </label>
    </div>`;

  let hasExported = false;
  let contentEl;
  let actionsEl;

  const syncButtonState = () => {
    const checkbox = contentEl.querySelector("#confirm-exported");
    const continueBtn = actionsEl.querySelector("#btn-continue-delete");
    if (!checkbox || !continueBtn) return;
    const enabled = hasExported && checkbox.checked;
    continueBtn.disabled = !enabled;
    continueBtn.classList.toggle("opacity-50", !enabled);
    continueBtn.classList.toggle("cursor-not-allowed", !enabled);
  };

  ({ contentEl, actionsEl } = modal.open({
    title: "删除事项",
    content,
    size: "sm",
    focusPrimary: false,
    actions: [
      { text: "关闭", className: "themed-button-secondary border px-4 py-2 rounded", role: "secondary" },
      {
        text: "导出Excel备份",
        id: "btn-export-excel",
        className: "themed-button-secondary border px-4 py-2 rounded",
        role: "secondary",
        keepOpen: true,
        handler: async () => {
          const exported = await onExportExcel();
          if (exported) {
            hasExported = true;
            syncButtonState();
          }
        },
      },
      {
        text: "已导出，继续删除",
        id: "btn-continue-delete",
        className: "themed-button-primary px-4 py-2 rounded opacity-50 cursor-not-allowed",
        role: "primary",
        disabled: true,
        keepOpen: true,
        handler: async () => {
          const checkbox = contentEl.querySelector("#confirm-exported");
          if (!hasExported || !checkbox?.checked) {
            notify("请先导出 Excel，并勾选确认后再继续。", "error");
            return;
          }
          const res = await eventService.deleteCurrentEvent({
            message: `此操作将永久删除事项 "${event.name}" 及其所有礼金记录，且无法恢复。请输入管理密码以确认。`,
            forceVerify: true,
          });
          if (res.ok) {
            modal.close();
            notify(`事项 "${res.eventName}" 已被成功删除。`, "success");
            onDeleted();
          } else if (res.error) {
            notify(res.error, "error");
          }
        },
      },
    ],
  }));

  contentEl.querySelector("#confirm-exported")?.addEventListener("change", syncButtonState);
}

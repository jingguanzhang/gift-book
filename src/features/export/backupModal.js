/**
 * 备份 / 恢复数据弹窗
 */
export function openBackupModal({ store, backupService, modal, notify }) {
  if (!store.get("currentEvent")) return;

  const content = `
    <div class="space-y-5 text-left">
      <p class="text-sm text-gray-600">可将当前事项数据备份为 JSON 或数据库（BIN）文件，亦可导入 BIN 文件进行恢复。</p>
      <div class="grid sm:grid-cols-2 gap-3">
        <button type="button" id="btn-backup-json" class="w-full themed-button-secondary border px-4 py-2 rounded">导出 JSON 数据</button>
        <button type="button" id="btn-backup-bin" class="w-full themed-button-primary px-4 py-2 rounded">导出备份 (BIN)</button>
      </div>
      <div class="border-t pt-4 space-y-3">
        <label class="block text-sm font-medium text-gray-700">导入备份文件</label>
        <input type="file" id="backup-import-file" accept=".bin" class="w-full text-sm text-gray-600 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-gray-200 file:text-gray-700 hover:file:bg-gray-300" />
        <div class="flex items-center mt-2">
          <input type="checkbox" id="clear-old-data-on-import" class="h-4 w-4 themed-ring rounded border-gray-300">
          <label for="clear-old-data-on-import" class="ml-2 block text-sm text-gray-800">导入前清空当前事项的所有旧数据</label>
        </div>
        <p class="text-xs text-gray-500 -mt-1">默认不勾选，即以追加方式导入新数据。</p>
        <button type="button" id="btn-restore-backup" class="w-full themed-button-primary px-4 py-2 rounded">导入并恢复</button>
        <p class="text-xs text-gray-500">导入时需输入当前事项的管理密码，请确保备份来源可靠。</p>
      </div>
    </div>`;

  const { contentEl } = modal.open({
    title: "备份 / 恢复数据",
    content,
    size: "sm",
    actions: [{ text: "关闭", className: "themed-button-secondary border px-4 py-2 rounded", role: "secondary" }],
  });

  const exportJsonBtn = contentEl.querySelector("#btn-backup-json");
  const exportBinBtn = contentEl.querySelector("#btn-backup-bin");
  const restoreBtn = contentEl.querySelector("#btn-restore-backup");
  const fileInput = contentEl.querySelector("#backup-import-file");
  const clearCheckbox = contentEl.querySelector("#clear-old-data-on-import");

  exportJsonBtn.addEventListener("click", async () => {
    exportJsonBtn.disabled = true;
    const res = await backupService.exportAsJson();
    exportJsonBtn.disabled = false;
    if (res.ok) notify("JSON 备份已导出。", "success");
    else if (res.error) notify(res.error, "error");
  });

  exportBinBtn.addEventListener("click", async () => {
    exportBinBtn.disabled = true;
    const res = await backupService.exportAsBinary();
    exportBinBtn.disabled = false;
    if (res.ok) notify("加密备份已导出。", "success");
    else if (res.error) notify(res.error, "error");
  });

  restoreBtn.addEventListener("click", async () => {
    const file = fileInput.files?.[0];
    if (!file) {
      notify("请先选择要导入的备份文件。", "error");
      return;
    }
    const clearOldData = Boolean(clearCheckbox.checked);
    restoreBtn.disabled = true;
    const res = await backupService.importFromBinary(file, { clearOldData });
    restoreBtn.disabled = false;

    if (res.ok) {
      modal.close();
      notify(`数据恢复成功，${res.replaced ? "替换" : "追加"}了 ${res.count} 条记录。`, "success");
    } else if (res.cancelled && res.info) {
      notify(res.info, "info");
    } else if (res.error) {
      notify(res.error, "error");
    }
  });
}

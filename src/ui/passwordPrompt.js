import { escapeHtml } from "../shared/escape.js";

/**
 * 基于 ModalManager 的管理员密码输入弹窗（供 AuthService 注入）
 * @param {import("./modal.js").ModalManager} modal
 */
export function createAdminPasswordPrompt(modal) {
  return ({ title, message, allowCache, cacheMinutes }) =>
    new Promise((resolve) => {
      let settled = false;
      const finish = (val) => {
        if (settled) return;
        settled = true;
        resolve(val);
      };

      const content = `
        ${message ? `<p class="text-sm text-gray-600 mb-3">${escapeHtml(message)}</p>` : ""}
        <input type="password" id="admin-pwd-input" class="w-full p-2 border rounded themed-ring" placeholder="请输入管理密码">`;

      let leftSlot = null;
      if (allowCache) {
        leftSlot = document.createElement("div");
        leftSlot.className = "flex items-center mr-auto";
        leftSlot.innerHTML = `
          <input type="checkbox" id="skip-verify-cache" class="w-4 h-4 rounded themed-ring cursor-pointer">
          <label for="skip-verify-cache" class="ml-2 text-sm text-gray-600 cursor-pointer select-none whitespace-nowrap">${escapeHtml(cacheMinutes)}分钟内不再校验管理密码</label>`;
      }

      const { contentEl } = modal.open({
        title,
        content,
        size: "sm",
        leftSlot,
        focusSelector: "#admin-pwd-input",
        onDismiss: () => finish(null),
        actions: [
          {
            text: "取消",
            className: "themed-button-secondary border px-4 py-2 rounded",
            role: "secondary",
            handler: () => finish(null),
          },
          {
            text: "确认",
            className: "themed-button-primary px-4 py-2 rounded",
            role: "primary",
            handler: () => {
              const input = contentEl.querySelector("#admin-pwd-input");
              const checkbox = leftSlot?.querySelector("#skip-verify-cache");
              finish({
                password: input ? input.value : "",
                remember: Boolean(checkbox?.checked),
              });
            },
          },
        ],
      });
    });
}

/**
 * 备份文件独立解密密码输入弹窗（供 BackupService 注入）
 * @param {import("./modal.js").ModalManager} modal
 */
export function createBackupPasswordPrompt(modal) {
  return () =>
    new Promise((resolve) => {
      let settled = false;
      const finish = (val) => {
        if (settled) return;
        settled = true;
        resolve(val);
      };

      const content = `
        <p class="text-sm text-yellow-700 bg-yellow-50 p-3 rounded-md mb-3">
          使用当前事项密码解密失败。备份文件可能使用了不同的密码。
        </p>
        <input type="password" id="backup-pwd-input" class="w-full p-2 border rounded themed-ring" placeholder="请输入备份文件的解密密码">`;

      const { contentEl } = modal.open({
        title: "输入解密密码",
        content,
        size: "sm",
        focusSelector: "#backup-pwd-input",
        onDismiss: () => finish(null),
        actions: [
          {
            text: "取消",
            className: "themed-button-secondary border px-4 py-2 rounded",
            role: "secondary",
            handler: () => finish(null),
          },
          {
            text: "确认",
            className: "themed-button-primary px-4 py-2 rounded",
            role: "primary",
            handler: () => {
              const input = contentEl.querySelector("#backup-pwd-input");
              finish(input ? input.value : "");
            },
          },
        ],
      });
    });
}

import { getTheme } from "../config/themes.js";
import { GuestSettingsStorage } from "../infra/storage.js";
import { revokeObjectUrl } from "../shared/download.js";
import { escapeHtml, sanitizeRichText } from "../shared/escape.js";

/**
 * 副屏显示设置弹窗（收款码位置/上传 + Pell 富文本编辑器）
 */
export async function openGuestSettingsModal({ qrCache, modal, currentThemeId, onSaved }) {
  const settings = GuestSettingsStorage.get();
  const currentLayout = settings.layout || "hidden";
  const customText = sanitizeRichText(settings.customText || "");

  const [alipayUrl, wechatUrl] = await Promise.all([qrCache.getUrl("alipay-qr"), qrCache.getUrl("wechat-qr")]);
  const previewUrls = [alipayUrl, wechatUrl].filter(Boolean);

  let pendingAlipayFile = null;
  let pendingWechatFile = null;
  let alipayCleared = false;
  let wechatCleared = false;

  const content = `
    <div class="space-y-6 text-left">
      <div>
        <label class="block text-sm font-medium text-gray-700">显示收款码</label>
        <div class="flex space-x-4 mt-2">
          <label class="flex items-center space-x-2 cursor-pointer">
            <input type="radio" name="layout-position" value="hidden" class="themed-text-radio themed-ring" ${currentLayout === "hidden" ? "checked" : ""}>
            <span>不显示</span>
          </label>
          <label class="flex items-center space-x-2 cursor-pointer">
            <input type="radio" name="layout-position" value="left" class="themed-text-radio themed-ring" ${currentLayout === "left" ? "checked" : ""}>
            <span>左侧显示</span>
          </label>
          <label class="flex items-center space-x-2 cursor-pointer">
            <input type="radio" name="layout-position" value="right" class="themed-text-radio themed-ring" ${currentLayout === "right" ? "checked" : ""}>
            <span>右侧显示</span>
          </label>
        </div>
      </div>

      <div class="flex flex-col sm:flex-row space-y-4 sm:space-y-0 sm:space-x-4">
        <div class="flex-1">
          <div class="flex justify-between items-center mb-1">
            <label class="block text-sm font-medium text-gray-700">支付宝 收款码</label>
            <button type="button" id="alipay-clear-btn" class="text-xs text-red-600 hover:underline ${alipayUrl ? "" : "hidden"}">清空</button>
          </div>
          <input type="file" id="alipay-upload" accept="image/*" class="w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-gray-200 file:text-gray-700 hover:file:bg-gray-300">
          <img id="alipay-preview" src="${escapeHtml(alipayUrl || "")}" alt="支付宝预览" class="mt-2 rounded-lg ${alipayUrl ? "" : "hidden"} max-w-full h-auto max-h-32 object-contain border p-1 bg-white">
        </div>
        <div class="flex-1">
          <div class="flex justify-between items-center mb-1">
            <label class="block text-sm font-medium text-gray-700">微信 收款码</label>
            <button type="button" id="wechat-clear-btn" class="text-xs text-red-600 hover:underline ${wechatUrl ? "" : "hidden"}">清空</button>
          </div>
          <input type="file" id="wechat-upload" accept="image/*" class="w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-gray-200 file:text-gray-700 hover:file:bg-gray-300">
          <img id="wechat-preview" src="${escapeHtml(wechatUrl || "")}" alt="微信预览" class="mt-2 rounded-lg ${wechatUrl ? "" : "hidden"} max-w-full h-auto max-h-32 object-contain border p-1 bg-white">
        </div>
      </div>

      <div>
        <label class="block text-sm font-medium text-gray-700">自定义文字</label>
        <div id="pell-editor-container" class="mt-1"></div>
      </div>
    </div>`;

  let editor = null;
  let contentEl;

  ({ contentEl } = modal.open({
    title: "副屏显示设置",
    content,
    size: "md",
    focusPrimary: false,
    onCleanup: () => previewUrls.forEach(revokeObjectUrl),
    actions: [
      { text: "取消", className: "themed-button-secondary border px-4 py-2 rounded-lg font-bold", role: "secondary" },
      {
        text: "保存设置",
        className: "themed-button-primary px-4 py-2 rounded-lg font-bold",
        role: "primary",
        keepOpen: true,
        handler: async () => {
          try {
            if (alipayCleared) await qrCache.delete("alipay-qr");
            else if (pendingAlipayFile) await qrCache.save("alipay-qr", pendingAlipayFile);

            if (wechatCleared) await qrCache.delete("wechat-qr");
            else if (pendingWechatFile) await qrCache.save("wechat-qr", pendingWechatFile);

            const layout = contentEl.querySelector('input[name="layout-position"]:checked')?.value || "hidden";
            const sanitizedText = sanitizeRichText(editor ? editor.content.innerHTML : customText);
            GuestSettingsStorage.save({ layout, customText: sanitizedText });

            await onSaved();
            modal.close();
          } catch (error) {
            console.error("[GuestSettings] 保存失败:", error);
            alert("保存设置失败，请重试。");
          }
        },
      },
    ],
  }));

  const bindQrPicker = (type) => {
    const upload = contentEl.querySelector(`#${type}-upload`);
    const preview = contentEl.querySelector(`#${type}-preview`);
    const clearBtn = contentEl.querySelector(`#${type}-clear-btn`);

    upload.addEventListener("change", () => {
      const file = upload.files?.[0];
      if (!file) return;
      if (type === "alipay") {
        pendingAlipayFile = file;
        alipayCleared = false;
      } else {
        pendingWechatFile = file;
        wechatCleared = false;
      }
      const nextUrl = URL.createObjectURL(file);
      previewUrls.push(nextUrl);
      preview.src = nextUrl;
      preview.classList.remove("hidden");
      clearBtn.classList.remove("hidden");
    });

    clearBtn.addEventListener("click", () => {
      preview.src = "";
      preview.classList.add("hidden");
      upload.value = "";
      clearBtn.classList.add("hidden");
      if (type === "alipay") {
        pendingAlipayFile = null;
        alipayCleared = true;
      } else {
        pendingWechatFile = null;
        wechatCleared = true;
      }
    });
  };

  bindQrPicker("alipay");
  bindQrPicker("wechat");

  const editorContainer = contentEl.querySelector("#pell-editor-container");
  if (!window.pell) {
    console.error("[GuestSettings] Pell.js 未加载");
    return;
  }

  editor = window.pell.init({
    element: editorContainer,
    onChange: () => {},
    defaultParagraphSeparator: "div",
    styleWithCSS: false,
    actions: [
      { icon: '<i class="ri-bold" title="加粗"></i>', title: "Bold", result: () => window.pell.exec("bold") },
      { icon: '<i class="ri-italic" title="斜体"></i>', title: "Italic", result: () => window.pell.exec("italic") },
      { icon: '<i class="ri-underline" title="下划线"></i>', title: "Underline", result: () => window.pell.exec("underline") },
    ],
  });
  editor.content.innerHTML = customText;

  const actionbar = editorContainer.querySelector(".pell-actionbar");
  const sizeSelect = document.createElement("select");
  sizeSelect.className = "custom-pell-select";
  sizeSelect.title = "字号";
  sizeSelect.innerHTML = `<option value="1">小</option><option value="3" selected>中</option><option value="5">大</option><option value="7">特大</option>`;
  sizeSelect.addEventListener("change", () => {
    window.pell.exec("fontSize", sizeSelect.value);
    editor.content.focus();
  });
  actionbar.appendChild(sizeSelect);

  const colorInput = document.createElement("input");
  colorInput.type = "color";
  colorInput.className = "custom-pell-color";
  colorInput.title = "文字颜色";
  // 修复旧版给 input[type="color"] 赋无效 CSS 变量的问题，使用当前主题合法 Hex 色值
  colorInput.value = getTheme(currentThemeId).primaryHex;
  colorInput.addEventListener("change", () => {
    window.pell.exec("foreColor", colorInput.value);
    editor.content.focus();
  });
  actionbar.appendChild(colorInput);

  const syncToolbar = () => {
    const size = document.queryCommandValue("fontSize") || "3";
    if (sizeSelect.value !== size) sizeSelect.value = size;
  };
  editor.content.addEventListener("keyup", syncToolbar);
  editor.content.addEventListener("mouseup", syncToolbar);
}

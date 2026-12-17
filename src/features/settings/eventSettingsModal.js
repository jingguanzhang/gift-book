import { PDF_ENGINES } from "../../config/constants.js";
import { isMobile } from "../../shared/env.js";
import { escapeHtml } from "../../shared/escape.js";
import { populateVoiceSelect } from "../../ui/voiceSelect.js";

/**
 * 打开事项基础设置弹窗
 */
export function openEventSettingsModal({ store, eventService, speechService, modal, notify, onOpenStyleSettings }) {
  const event = store.get("currentEvent");
  if (!event) return;

  const mobile = isMobile();
  const [startDate = "", startTime = ""] = (event.startDateTime || "").split("T");
  const [endDate = "", endTime = ""] = (event.endDateTime || "").split("T");
  const currentEngine = mobile ? "pdf-lib" : event.printOptions?.pdfEngine || "browser";

  const engineRadios = PDF_ENGINES.map((engine) => {
    const disabled = mobile && engine.desktopOnly;
    return `
      <label class="flex items-center gap-2 ${disabled ? "opacity-50 cursor-not-allowed" : "cursor-pointer"}">
        <input type="radio" name="edit-pdf-engine" value="${escapeHtml(engine.id)}" class="themed-text-radio themed-ring" ${engine.id === currentEngine ? "checked" : ""} ${disabled ? "disabled" : ""}>
        <span>${escapeHtml(engine.label)}</span>
      </label>`;
  }).join("");

  const content = `
    <div class="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4 text-left">
      <div class="space-y-4">
        <div>
          <label for="edit-event-name-input" class="block text-sm font-medium text-gray-700">事项名称</label>
          <input type="text" id="edit-event-name-input" class="w-full mt-1 p-2 border rounded themed-ring" value="${escapeHtml(event.name || "")}">
        </div>
        <div>
          <label for="edit-event-voice" class="block text-sm font-medium text-gray-700">语音播报音色</label>
          <div class="flex items-center gap-2 mt-1">
            <select id="edit-event-voice" class="text-sm flex-grow w-full p-2 border rounded themed-ring">
              <option value="">默认音色</option>
            </select>
            <button type="button" id="preview-edit-voice-btn" class="themed-button-secondary border p-2 rounded whitespace-nowrap text-xs">
              <i class="ri-volume-up-line"></i> 预览
            </button>
          </div>
        </div>
        <div>
          <label for="edit-min-speech-amount" class="block text-sm font-medium text-gray-700">语音播报起报金额 (元)</label>
          <input type="number" id="edit-min-speech-amount" min="0" step="1" class="w-full mt-1 p-2 border rounded themed-ring" value="${escapeHtml(event.minSpeechAmount || 0)}">
          <p class="text-xs text-gray-500 mt-1">只有大于或等于此金额的礼金才会被播报。设置为0则全部播报。</p>
        </div>
        <div>
          <label for="edit-event-recorder" class="block text-sm font-medium text-gray-700">记账人</label>
          <input type="text" id="edit-event-recorder" class="w-full mt-1 p-2 border rounded themed-ring" value="${escapeHtml(event.recorder || "")}">
        </div>
        <div>
          <label class="flex items-center cursor-pointer">
            <input type="checkbox" id="edit-hide-privacy" class="w-4 h-4 themed-ring rounded mr-2" ${event.hidePrivacy ? "checked" : ""}>
            <span class="text-sm font-medium text-gray-700">副屏信息脱敏显示</span>
          </label>
          <p class="text-xs text-gray-500 mt-1">开启后，副屏仅显示最新录入记录的完整姓名，其他记录脱敏显示。</p>
        </div>
      </div>

      <div class="space-y-4">
        <div>
          <label class="block text-sm font-medium text-gray-700">事项开始时间</label>
          <div class="flex gap-2 mt-1">
            <input type="date" id="edit-start-date" required class="w-full p-2 border rounded themed-ring" value="${escapeHtml(startDate)}">
            <input type="time" id="edit-start-time" required class="w-full p-2 border rounded themed-ring" value="${escapeHtml(startTime)}">
          </div>
        </div>
        <div>
          <label class="block text-sm font-medium text-gray-700">事项结束时间</label>
          <div class="flex gap-2 mt-1">
            <input type="date" id="edit-end-date" required class="w-full p-2 border rounded themed-ring" value="${escapeHtml(endDate)}">
            <input type="time" id="edit-end-time" required class="w-full p-2 border rounded themed-ring" value="${escapeHtml(endTime)}">
          </div>
        </div>
        <div class="mt-4 pt-4">
          <span class="block text-sm font-medium text-gray-700">PDF渲染方式</span>
          <div class="space-y-2 text-sm text-gray-700 mt-2">
            ${engineRadios}
            ${
              mobile
                ? `<p class="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded p-2">检测到移动端环境，仅支持 PDF-LIB.JS 引擎，浏览器打印已自动停用。</p>`
                : `<p class="text-xs text-gray-500">浏览器另存为PDF文件较小，不兼容移动端（打印时请勾选“背景图形”）；PDF-LIB.JS 生成的文件稍大，支持多平台。</p>`
            }
          </div>
        </div>
      </div>
    </div>`;

  const { contentEl } = modal.open({
    title: "设置事项",
    content,
    size: "lg",
    actions: [
      {
        text: "礼簿样式设置",
        className: "border px-4 py-2 rounded themed-button-secondary mr-auto",
        role: "secondary",
        keepOpen: true,
        handler: () => onOpenStyleSettings(),
      },
      { text: "取消", className: "themed-button-secondary border px-4 py-2 rounded", role: "secondary" },
      {
        text: "保存",
        className: "themed-button-primary px-4 py-2 rounded",
        role: "primary",
        keepOpen: true,
        handler: async () => {
          // 在可能弹出密码校验弹窗前先采集全部表单值
          const patch = {
            name: contentEl.querySelector("#edit-event-name-input").value,
            voiceName: contentEl.querySelector("#edit-event-voice").value,
            minSpeechAmount: contentEl.querySelector("#edit-min-speech-amount").value,
            startDateTime: `${contentEl.querySelector("#edit-start-date").value}T${contentEl.querySelector("#edit-start-time").value}`,
            endDateTime: `${contentEl.querySelector("#edit-end-date").value}T${contentEl.querySelector("#edit-end-time").value}`,
            recorder: contentEl.querySelector("#edit-event-recorder").value,
            hidePrivacy: contentEl.querySelector("#edit-hide-privacy").checked,
            pdfEngine: mobile ? "pdf-lib" : contentEl.querySelector('input[name="edit-pdf-engine"]:checked')?.value || "browser",
          };

          const res = await eventService.updateEventSettings(patch);
          if (res.ok) {
            modal.close();
            notify("事项设置更新成功。", "success");
          } else if (res.cancelled && res.info) {
            notify(res.info, "info");
          } else if (res.error) {
            notify(res.error, "error");
          }
        },
      },
    ],
  });

  const voiceSelect = contentEl.querySelector("#edit-event-voice");
  populateVoiceSelect(voiceSelect, speechService, event.voiceName || "");

  contentEl.querySelector("#preview-edit-voice-btn").addEventListener("click", () => {
    const res = speechService.preview(voiceSelect.value, {
      onError: () => notify("语音播报失败，请检查系统或浏览器 TTS 语音设置。", "warning", 5000),
    });
    if (!res.ok) {
      notify("当前浏览器不支持语音播报功能。", "error");
    } else if (res.warning) {
      notify(res.warning, "warning", 6000);
    }
  });
}

import { DEFAULT_THEME_ID, THEMES } from "../../config/themes.js";
import { isValidEventTimeRange } from "../../domain/event.js";
import { getCurrentDateTime } from "../../shared/date.js";
import { escapeHtml } from "../../shared/escape.js";
import { populateVoiceSelect } from "../../ui/voiceSelect.js";

/**
 * 事项选择与创建视图
 */
export class SetupView {
  /**
   * @param {{
   *   root: HTMLElement,
   *   eventService: import("../../services/eventService.js").EventService,
   *   speechService: import("../../services/speechService.js").SpeechService,
   *   modal: import("../../ui/modal.js").ModalManager,
   *   notify: (msg: string, type?: "info"|"success"|"error") => void,
   *   onEntered: (opts: { shouldNotifyEnded?: boolean }) => void,
   * }} deps
   */
  constructor({ root, eventService, speechService, modal, notify, onEntered }) {
    this.root = root;
    this.eventService = eventService;
    this.speechService = speechService;
    this.modal = modal;
    this.notify = notify;
    this.onEntered = onEntered;

    this.selectSection = root.querySelector("#select-event-section");
    this.orText = root.querySelector("#or-text");
    this.eventSelector = root.querySelector("#event-selector");
    this.unlockBtn = root.querySelector("#unlock-event-btn");
    this.createForm = root.querySelector("#create-event-form");
    this.nameInput = root.querySelector("#event-name");
    this.startDateInput = root.querySelector("#start-date");
    this.startTimeInput = root.querySelector("#start-time");
    this.endDateInput = root.querySelector("#end-date");
    this.endTimeInput = root.querySelector("#end-time");
    this.passwordInput = root.querySelector("#admin-password");
    this.themeSelect = root.querySelector("#event-theme");
    this.voiceSelect = root.querySelector("#event-voice");
    this.previewVoiceBtn = root.querySelector("#preview-create-voice-btn");
    this.recorderInput = root.querySelector("#event-recorder");

    this._renderThemeOptions();
    this._bindEvents();
  }

  _renderThemeOptions() {
    if (!this.themeSelect) return;
    this.themeSelect.innerHTML = THEMES.map(
      (t) => `<option value="${escapeHtml(t.id)}" ${t.id === DEFAULT_THEME_ID ? "selected" : ""}>${escapeHtml(t.label)}</option>`
    ).join("");
  }

  _bindEvents() {
    this.unlockBtn?.addEventListener("click", async () => {
      const eventId = parseInt(this.eventSelector.value, 10);
      if (!eventId) {
        this.notify("请先选择一个事项。");
        return;
      }
      const res = await this.eventService.unlockEvent(eventId);
      if (res.ok) {
        this.onEntered({ shouldNotifyEnded: res.shouldNotifyEnded });
      } else if (res.error) {
        this.notify(res.error, "error");
      }
    });

    this.createForm?.addEventListener("submit", (e) => {
      e.preventDefault();
      this._handleCreateSubmit();
    });

    this.previewVoiceBtn?.addEventListener("click", () => {
      const res = this.speechService.preview(this.voiceSelect.value, {
        onError: () => this.notify("语音播报失败，请检查系统或浏览器 TTS 语音设置。", "warning", 5000),
      });
      if (!res.ok) {
        this.notify("当前浏览器不支持语音播报功能。", "error");
      } else if (res.warning) {
        this.notify(res.warning, "warning", 6000);
      }
    });
  }

  resetDefaults() {
    const { date } = getCurrentDateTime();
    if (this.startDateInput) this.startDateInput.value = date;
    if (this.startTimeInput) this.startTimeInput.value = "00:00";
    if (this.endDateInput) this.endDateInput.value = date;
    if (this.endTimeInput) this.endTimeInput.value = "23:59";
    this.refreshVoices();
  }

  refreshVoices() {
    populateVoiceSelect(this.voiceSelect, this.speechService);
  }

  async refreshEventList() {
    const events = await this.eventService.listEvents();
    this.eventSelector.innerHTML = '<option value="">请选择一个事项</option>';

    if (events.length > 0) {
      this.selectSection.classList.remove("hidden");
      this.orText.classList.remove("hidden");
      events.forEach((event, index) => {
        const option = document.createElement("option");
        option.value = String(event.id);
        option.textContent = event.name;
        if (index === events.length - 1) option.selected = true;
        this.eventSelector.appendChild(option);
      });
    } else {
      this.selectSection.classList.add("hidden");
      this.orText.classList.add("hidden");
    }
  }

  _handleCreateSubmit() {
    const name = this.nameInput.value.trim();
    const startDateTime = `${this.startDateInput.value}T${this.startTimeInput.value}`;
    const endDateTime = `${this.endDateInput.value}T${this.endTimeInput.value}`;
    const password = this.passwordInput.value;
    const theme = this.themeSelect.value;
    const voiceName = this.voiceSelect.value;
    const recorder = this.recorderInput.value.trim();

    if (!name || !password || !this.startDateInput.value || !this.endDateInput.value) {
      this.notify("请填写所有必填项。", "error");
      return;
    }
    if (!isValidEventTimeRange(startDateTime, endDateTime)) {
      this.notify("开始时间必须早于结束时间。", "error");
      return;
    }

    const content = `
      <div class="text-left">
        <p class="mb-2">为确保管理密码输入无误，请再次输入以确认：</p>
        <input type="password" id="verify-create-pwd" class="w-full p-2 border rounded themed-ring" placeholder="再次输入管理密码">
        <p class="text-xs text-gray-500 mt-2">提示：两次密码需完全一致，才可以创建事项。</p>
      </div>`;

    const { contentEl } = this.modal.open({
      title: "确认管理密码",
      content,
      size: "sm",
      focusSelector: "#verify-create-pwd",
      actions: [
        { text: "取消", className: "themed-button-secondary border px-4 py-2 rounded", role: "secondary" },
        {
          text: "确认创建",
          className: "themed-button-primary px-4 py-2 rounded",
          role: "primary",
          keepOpen: true,
          handler: async () => {
            const verifyPwd = contentEl.querySelector("#verify-create-pwd")?.value || "";
            if (verifyPwd !== password) {
              this.notify("两次输入的管理密码不一致，请重新确认", "error");
              return;
            }
            const res = await this.eventService.createEvent({
              name,
              startDateTime,
              endDateTime,
              password,
              theme,
              voiceName,
              recorder,
            });
            if (res.ok) {
              this.createForm.reset();
              this.modal.close();
              this.onEntered({ shouldNotifyEnded: false });
              this.notify("事项创建成功。", "success");
            } else if (res.error) {
              this.notify(res.error, "error");
            }
          },
        },
      ],
    });
  }
}

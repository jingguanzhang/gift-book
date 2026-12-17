import { getTheme } from "../config/themes.js";
import { amountToChinese } from "../shared/money.js";

/**
 * 语音播报业务服务（按起报金额与主题文案规则播报）
 */
export class SpeechService {
  /**
   * @param {{ store: import("../core/store.js").Store, speech: import("../infra/speech.js").SpeechAdapter }} deps
   */
  constructor({ store, speech }) {
    this.store = store;
    this.speech = speech;
  }

  isSupported() {
    return this.speech.isSupported();
  }

  getChineseVoices() {
    return this.speech.getChineseVoices();
  }

  hasChineseVoices() {
    return this.getChineseVoices().length > 0;
  }

  onVoicesChanged(callback) {
    this.speech.onVoicesChanged(callback);
  }

  setEnabled(enabled) {
    this.store.setState({ isSpeechEnabled: Boolean(enabled) });
  }

  /**
   * 试听指定音色（仍尝试触发播报以兼容延迟加载默认音色的系统，同时返回缺失语音包提示）
   * @param {string} voiceName
   * @param {{ onError?: (reason: string) => void }} [options]
   * @returns {{ ok: boolean, reason?: "unsupported", warning?: string }}
   */
  preview(voiceName, { onError } = {}) {
    if (!this.speech.isSupported()) return { ok: false, reason: "unsupported" };
    const missingZhVoice = !voiceName && !this.hasChineseVoices();
    this.speech.speak("张三贺礼五百元整", { voiceName, cancelPrevious: true, onError });
    return {
      ok: true,
      warning: missingZhVoice
        ? "未检测到系统中文语音包，若无声音请检查操作系统或浏览器的 TTS 语音设置（本项目无需额外安装依赖）。"
        : undefined,
    };
  }

  speakGift(name, amount) {
    if (!this.store.get("isSpeechEnabled") || !this.speech.isSupported()) return;
    const event = this.store.get("currentEvent");
    if (!event) return;

    const minAmount = parseFloat(event.minSpeechAmount || 0) || 0;
    if (typeof amount === "number" && amount < minAmount) return;

    const ttsAmount = amountToChinese(amount).replace(/陆/g, "六");
    const theme = getTheme(event.theme);
    const text = theme.formatSpeech(name, ttsAmount);
    this.speech.speak(text, { voiceName: event.voiceName || "" });
  }
}

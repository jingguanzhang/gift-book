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

  onVoicesChanged(callback) {
    this.speech.onVoicesChanged(callback);
  }

  setEnabled(enabled) {
    this.store.setState({ isSpeechEnabled: Boolean(enabled) });
  }

  preview(voiceName) {
    if (!this.speech.isSupported()) return false;
    this.speech.speak("张三贺礼五百元整", { voiceName, cancelPrevious: true });
    return true;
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

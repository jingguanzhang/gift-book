import { hasSpeechApi } from "../shared/env.js";

/**
 * Web Speech API 适配层
 */
export class SpeechAdapter {
  isSupported() {
    return hasSpeechApi();
  }

  /**
   * 获取中文可用音色列表
   * @returns {SpeechSynthesisVoice[]}
   */
  getChineseVoices() {
    if (!this.isSupported()) return [];
    return window.speechSynthesis.getVoices().filter((v) => v.lang.startsWith("zh"));
  }

  /**
   * 朗读文本
   * @param {string} text
   * @param {{ voiceName?: string, cancelPrevious?: boolean }} [options]
   */
  speak(text, { voiceName = "", cancelPrevious = false } = {}) {
    if (!this.isSupported() || !text) return;
    if (cancelPrevious) {
      window.speechSynthesis.cancel();
    }
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "zh-CN";
    if (voiceName) {
      const matched = window.speechSynthesis.getVoices().find((v) => v.name === voiceName);
      if (matched) utterance.voice = matched;
    }
    window.speechSynthesis.speak(utterance);
  }

  /**
   * 监听音色列表异步加载
   * @param {() => void} callback
   */
  onVoicesChanged(callback) {
    if (!this.isSupported()) return;
    if (typeof window.speechSynthesis.addEventListener === "function") {
      window.speechSynthesis.addEventListener("voiceschanged", callback);
    } else if (window.speechSynthesis.onvoiceschanged !== undefined) {
      window.speechSynthesis.onvoiceschanged = callback;
    }
  }
}

import { hasSpeechApi } from "../shared/env.js";

/**
 * Web Speech API 适配层
 */
export class SpeechAdapter {
  isSupported() {
    return hasSpeechApi();
  }

  /**
   * 获取全部可用音色列表
   * @returns {SpeechSynthesisVoice[]}
   */
  getAllVoices() {
    if (!this.isSupported()) return [];
    return window.speechSynthesis.getVoices() || [];
  }

  /**
   * 获取中文可用音色列表
   * @returns {SpeechSynthesisVoice[]}
   */
  getChineseVoices() {
    return this.getAllVoices().filter((v) => String(v.lang || "").toLowerCase().startsWith("zh"));
  }

  /**
   * 朗读文本
   * @param {string} text
   * @param {{ voiceName?: string, cancelPrevious?: boolean, onError?: (reason: string) => void }} [options]
   */
  speak(text, { voiceName = "", cancelPrevious = false, onError } = {}) {
    if (!this.isSupported() || !text) return;
    const synth = window.speechSynthesis;
    if (cancelPrevious) {
      synth.cancel();
    }
    if (synth.paused && typeof synth.resume === "function") {
      synth.resume();
    }
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "zh-CN";
    if (voiceName) {
      const matched = this.getAllVoices().find((v) => v.name === voiceName);
      if (matched) utterance.voice = matched;
    }
    utterance.onerror = (event) => {
      const code = event?.error || "unknown";
      if (code !== "canceled" && code !== "interrupted") {
        console.warn("[Speech] 语音播报失败:", code);
        onError?.(code);
      }
    };
    synth.speak(utterance);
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

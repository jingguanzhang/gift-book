/**
 * 浏览器环境能力检测
 */
export function isMobile() {
  if (typeof navigator === "undefined") return false;
  return /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
}

export function hasLocalFontsApi() {
  return typeof window !== "undefined" && typeof window.queryLocalFonts === "function";
}

export function hasSpeechApi() {
  return typeof window !== "undefined" && "speechSynthesis" in window && !!window.speechSynthesis;
}

export function hasCacheApi() {
  return typeof window !== "undefined" && "caches" in window && !!window.caches;
}

/**
 * 空闲调度封装
 * @param {() => void} fn
 */
export function scheduleIdle(fn) {
  if (typeof requestIdleCallback === "function") {
    requestIdleCallback(fn);
  } else {
    setTimeout(fn, 16);
  }
}

export function waitForIdle() {
  return new Promise((resolve) => scheduleIdle(resolve));
}

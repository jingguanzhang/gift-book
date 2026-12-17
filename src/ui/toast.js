/**
 * 全局轻量提示（Toast），纯 textContent 渲染防止 XSS
 */
const TOAST_STYLES = {
  info: { icon: "ri-information-line", bg: "bg-blue-600" },
  success: { icon: "ri-check-line", bg: "bg-green-600" },
  warning: { icon: "ri-alert-line", bg: "bg-amber-600" },
  error: { icon: "ri-error-warning-line", bg: "themed-button-primary" },
};

/**
 * @param {string} message
 * @param {"info"|"success"|"warning"|"error"} [type="info"]
 * @param {number} [duration=3000]
 */
export function showToast(message, type = "info", duration = 3000) {
  const el = document.createElement("div");
  const style = TOAST_STYLES[type] || TOAST_STYLES.info;
  el.className = `fixed top-5 right-5 max-w-md flex items-center px-4 py-3 rounded-lg shadow-xl text-white z-[100] transition-all duration-500 ease-in-out opacity-0 -translate-y-full ${style.bg}`;

  const icon = document.createElement("i");
  icon.className = `${style.icon} text-xl mr-1.5 shrink-0`;
  const text = document.createElement("span");
  text.textContent = message;

  el.append(icon, text);
  document.body.appendChild(el);

  requestAnimationFrame(() => {
    el.classList.remove("opacity-0", "-translate-y-full");
  });

  setTimeout(() => {
    el.classList.add("opacity-0", "-translate-y-full");
    el.addEventListener("transitionend", () => el.remove(), { once: true });
    // 兜底移除（避免无动画环境残留）
    setTimeout(() => el.remove(), 600);
  }, duration);
}

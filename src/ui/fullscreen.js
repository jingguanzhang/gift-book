/**
 * 切换全屏状态
 */
export function toggleFullscreen() {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen?.().catch((err) => {
      console.error("[Fullscreen] 进入全屏失败:", err?.message || err);
    });
  } else {
    document.exitFullscreen?.();
  }
}

/**
 * 绑定全屏按钮与图标同步（主副屏共用）
 * @param {{ button: HTMLElement|null, icon: HTMLElement|null, onChange?: (isFullscreen: boolean) => void }} options
 */
export function bindFullscreenToggle({ button, icon, onChange }) {
  button?.addEventListener("click", toggleFullscreen);

  document.addEventListener("fullscreenchange", () => {
    const isFullscreen = Boolean(document.fullscreenElement);
    if (icon) {
      icon.classList.toggle("ri-fullscreen-exit-line", isFullscreen);
      icon.classList.toggle("ri-fullscreen-line", !isFullscreen);
    }
    onChange?.(isFullscreen);
  });
}

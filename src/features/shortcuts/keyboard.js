/**
 * 主屏全局键盘快捷键管理
 * - Ctrl/Cmd + P：打印/导出 PDF
 * - 弹窗内 Esc / Enter：取消 / 确认
 * - 主界面非输入态 ArrowLeft / ArrowRight：翻页
 * - 主界面姓名与金额均非空时 Enter：快速提交
 */
export function bindKeyboardShortcuts({ isMainVisible, modal, onPrint, onPrevPage, onNextPage, onQuickSubmit }) {
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "p" && isMainVisible()) {
      e.preventDefault();
      onPrint();
      return;
    }

    const active = document.activeElement;

    if (modal.isOpen()) {
      if (e.key === "Escape") {
        e.preventDefault();
        if (!modal.triggerRole("secondary")) {
          modal.dismiss();
        }
        return;
      }
      if (
        e.key === "Enter" &&
        active?.tagName !== "TEXTAREA" &&
        !active?.classList?.contains("gridjs-input") &&
        active?.dataset?.ignoreModalEnter === undefined
      ) {
        e.preventDefault();
        modal.triggerRole("primary");
      }
      return;
    }

    if (!isMainVisible()) return;

    const inField = active?.tagName === "INPUT" || active?.tagName === "TEXTAREA" || active?.tagName === "SELECT";
    if (!inField) {
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        onPrevPage();
        return;
      }
      if (e.key === "ArrowRight") {
        e.preventDefault();
        onNextPage();
        return;
      }
    }

    if (e.key === "Enter" && active?.tagName !== "TEXTAREA") {
      if (onQuickSubmit()) {
        e.preventDefault();
      }
    }
  });
}

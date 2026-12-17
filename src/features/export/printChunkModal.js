/**
 * 超阈值分批打印/导出 PDF 弹窗
 */
export function openPrintChunkModal({ chunks, modal, onRunChunk }) {
  const itemsHtml = chunks
    .map((chunk, i) => {
      const startRecord = chunk.start + 1;
      const endRecord = chunk.end;
      const label = `打印第 ${i + 1} 部分 (记录 ${startRecord} - ${endRecord})`;
      return `
        <div class="print-chunk-item flex justify-between items-center p-3 rounded-lg cursor-pointer themed-link-hover" data-chunk-index="${i}">
          <span class="main-text">${label}</span>
          <span class="status-icon text-green-600 font-bold"></span>
        </div>`;
    })
    .join("");

  const content = `
    <p class="mb-4 text-sm text-gray-700">由于礼金记录数较多，为防止渲染时卡死，需要分批打印导出，请选择要导出的部分：</p>
    <div class="space-y-2 border rounded-lg p-2 max-h-[50vh] overflow-y-auto">${itemsHtml}</div>`;

  const { contentEl } = modal.open({
    title: "分批打印/导出PDF",
    content,
    size: "sm",
    actions: [{ text: "关闭", className: "themed-button-secondary border px-4 py-2 rounded", role: "secondary" }],
  });

  contentEl.addEventListener("click", async (e) => {
    const el = e.target.closest(".print-chunk-item");
    if (!el || el.dataset.status === "completed" || el.dataset.status === "running") return;

    const idx = parseInt(el.dataset.chunkIndex, 10);
    const chunk = chunks[idx];
    const mainText = el.querySelector(".main-text");
    const statusIcon = el.querySelector(".status-icon");
    const originalText = mainText.textContent;

    el.dataset.status = "running";
    el.classList.add("cursor-wait");
    mainText.textContent = "生成中...";

    const ok = await onRunChunk(chunk);

    el.classList.remove("cursor-wait");
    if (ok) {
      el.dataset.status = "completed";
      mainText.textContent = `${originalText} (已完成)`;
      statusIcon.innerHTML = "&#10004;";
      el.classList.add("cursor-default", "opacity-70");
    } else {
      delete el.dataset.status;
      mainText.textContent = originalText;
    }
  });
}

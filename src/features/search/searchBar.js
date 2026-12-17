import { formatRemarkText } from "../../domain/remark.js";
import { escapeHtml } from "../../shared/escape.js";

/**
 * 姓名搜索栏控制器（自动等待全量解密后再匹配）
 */
export function bindSearchBar({ input, icon, giftService, modal, notify, onSelectGift }) {
  const runSearch = async () => {
    const term = input.value.trim();
    if (!term) {
      notify("请输入姓名进行搜索。");
      return;
    }

    input.blur();
    const results = await giftService.searchByName(term);
    if (results.length === 0) {
      notify(`没有找到姓名为 "${term}" 的记录`);
      return;
    }

    const listHtml = results
      .map(({ gift, originalIndex }) => {
        const d = gift.data;
        const remarkText = formatRemarkText(d.remarkData);
        const remarkHtml = remarkText ? `<p class="text-sm text-red-500 mt-1"><strong>备注:</strong> ${escapeHtml(remarkText)}</p>` : "";
        return `
          <div class="p-3 border-b flex justify-between items-center">
            <div>
              <p><strong>姓名:</strong> ${escapeHtml(d.name)}</p>
              <p><strong>金额:</strong> ${Number(d.amount).toFixed(2)} 元 (${escapeHtml(d.type)})</p>
              ${remarkHtml}
            </div>
            <button type="button" class="view-details-btn themed-button-primary px-3 py-1 rounded" data-gift-index="${originalIndex}">查看详情</button>
          </div>`;
      })
      .join("");

    const { contentEl } = modal.open({
      title: `"${term}" 的搜索结果`,
      content: `<div class="max-h-80 overflow-y-auto">${listHtml}</div>`,
      size: "sm",
      actions: [{ text: "关闭", className: "themed-button-secondary border px-4 py-2 rounded", role: "secondary" }],
    });

    contentEl.addEventListener("click", (e) => {
      const btn = e.target.closest(".view-details-btn");
      if (!btn) return;
      const idx = parseInt(btn.dataset.giftIndex, 10);
      if (!Number.isNaN(idx)) onSelectGift(idx);
    });
  };

  icon?.addEventListener("click", runSearch);
  input?.addEventListener("keyup", (e) => {
    if (e.key === "Enter") runSearch();
  });
}

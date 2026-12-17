import { CONFIG } from "../../config/constants.js";
import { getItemsPerPage, mergePrintOptions } from "../../domain/event.js";
import { getStyleDefaults, resolveRemarkDisplay, STYLE_FIELD_CONFIGS } from "../../domain/style.js";
import { revokeObjectUrl } from "../../shared/download.js";
import { hasLocalFontsApi, isMobile } from "../../shared/env.js";
import { escapeHtml } from "../../shared/escape.js";

function buildColorPickerHtml(field, prop, label, value) {
  const safeVal = escapeHtml(value);
  return `
    <div class="flex items-center">
      <label class="block font-medium text-gray-500 mr-1 whitespace-nowrap">${escapeHtml(label)}</label>
      <div class="flex flex-1 items-center w-full border border-gray-300 rounded overflow-hidden h-[38px] relative">
        <input type="color" data-field="${escapeHtml(field)}" data-prop="${escapeHtml(prop)}" value="${safeVal}"
          class="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10">
        <div class="color-preview w-8 h-full border-r border-gray-200" style="background-color: ${safeVal}"></div>
        <span class="color-text flex-1 text-center text-sm text-gray-600 font-mono bg-white h-full leading-[38px]">${safeVal}</span>
      </div>
    </div>`;
}

function buildFontSelectHtml(field, selectedFont, fonts, { label = "字体", defaultLabel = "系统默认字体", id = "" } = {}) {
  const options = fonts
    .map(
      (f) =>
        `<option value="${escapeHtml(f.postscriptName)}" style="font-family: '${escapeHtml(f.family)}', sans-serif;" ${
          f.postscriptName === selectedFont ? "selected" : ""
        }>${escapeHtml(f.fullName || f.family)}</option>`
    )
    .join("");

  // 若已选中字体尚未在内存列表里，保留一个占位选项避免保存时意外清空
  const hasSelectedInList = !selectedFont || fonts.some((f) => f.postscriptName === selectedFont);
  const fallbackOption = hasSelectedInList
    ? ""
    : `<option value="${escapeHtml(selectedFont)}" selected>${escapeHtml(selectedFont)}</option>`;

  const idAttr = id ? `id="${escapeHtml(id)}"` : "";
  const labelHtml = label ? `<label ${id ? `for="${escapeHtml(id)}"` : ""} class="block font-medium text-gray-500 mr-1 whitespace-nowrap">${escapeHtml(label)}</label>` : "";

  return `
    <div class="flex items-center flex-1 min-w-0">
      ${labelHtml}
      <select ${idAttr} data-field="${escapeHtml(field)}" data-prop="font" data-default-label="${escapeHtml(defaultLabel)}"
        class="flex-1 w-full p-2 border border-gray-300 rounded themed-ring text-sm bg-white text-gray-700"
        ${fonts.length === 0 ? "disabled" : ""}>
        <option value="">${escapeHtml(defaultLabel)}</option>
        ${fallbackOption}
        ${options}
      </select>
    </div>`;
}

/**
 * 打开礼簿样式设置弹窗（本地字体原地刷新下拉框不丢失未保存改动；关闭时自动释放预览 Blob URL）
 */
export async function openStyleSettingsModal({ store, styleService, modal, notify }) {
  if (isMobile()) {
    notify("移动端请使用默认样式", "info");
    return;
  }

  const event = store.get("currentEvent");
  if (!event) return;

  const style = event.customStyle || {};
  const defaults = getStyleDefaults(event.theme);
  const printOptions = mergePrintOptions(event.printOptions);
  const remarkDisplay = resolveRemarkDisplay(style);
  const pdfFallbackFont = style.pdfFallback?.font || "";
  const cachedFonts = styleService.getCachedFonts().length > 0 ? styleService.getCachedFonts() : style.localFonts || [];

  const { bgUrl, coverUrl } = await styleService.loadCurrentAssetUrls();
  const previewUrls = [bgUrl, coverUrl].filter(Boolean);

  const textStyleHtml = STYLE_FIELD_CONFIGS.map((cfg) => {
    const custom = style[cfg.key] || {};
    const def = defaults[cfg.key];
    const fontHtml = buildFontSelectHtml(cfg.key, custom.font || "", cachedFonts);

    const inputsHtml =
      cfg.kind === "page-info"
        ? `
          ${buildColorPickerHtml(cfg.key, "themeColor", "主题色", custom.themeColor || def.themeColor)}
          ${buildColorPickerHtml(cfg.key, "baseColor", "基础字色", custom.baseColor || def.baseColor)}
          ${fontHtml}`
        : `
          <div class="flex items-center">
            <label class="block font-medium text-gray-500 mr-1 whitespace-nowrap">字号 (px)</label>
            <input type="number" data-field="${escapeHtml(cfg.key)}" data-prop="size" value="${escapeHtml(custom.size || def.size)}"
              class="flex-1 w-full p-2 border border-gray-300 rounded themed-ring text-center font-bold text-gray-700 bg-gray-50 focus:bg-white">
          </div>
          ${buildColorPickerHtml(cfg.key, "color", "颜色", custom.color || def.color)}
          ${fontHtml}`;

    return `
      <div class="p-4 border rounded-lg bg-white shadow-sm flex flex-col h-full">
        <h4 class="font-bold text-gray-800 mb-3 text-center pb-2 border-b border-gray-100 text-sm">${escapeHtml(cfg.label)}</h4>
        <div class="space-y-3 flex-1">${inputsHtml}</div>
      </div>`;
  }).join("");

  const isCustomCover = event.coverType === "custom";
  const content = `
    <div class="space-y-6 text-left max-h-[75vh] pr-1">
      <div class="p-3 rounded border border-gray-200">
        <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <div class="flex items-center justify-between mb-2">
              <div class="flex items-center gap-3">
                <label class="block text-sm font-bold text-gray-700">礼簿封面图</label>
                <label class="relative h-5 w-16 cursor-pointer">
                  <input type="checkbox" id="style-cover-toggle" class="sr-only peer" ${isCustomCover ? "checked" : ""}>
                  <div class="h-full w-full rounded-full bg-gray-300 transition-colors duration-300 peer-checked:bg-[var(--button-bg-color)]"></div>
                  <span class="absolute right-4 top-1/2 -translate-y-1/2 text-[10px] font-bold transition-opacity duration-300 peer-checked:opacity-0">默认</span>
                  <span class="absolute left-2 top-1/2 -translate-y-1/2 text-[10px] font-bold text-white opacity-0 transition-opacity duration-300 peer-checked:opacity-100">自定义</span>
                  <div class="absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow-md transition-transform duration-300 peer-checked:translate-x-[2.8rem]"></div>
                </label>
              </div>
            </div>
            <div id="style-cover-section" class="mt-2 pl-1 ${isCustomCover ? "" : "hidden"}">
              <div id="style-cover-preview-area" class="items-center gap-4 ${coverUrl ? "flex" : "hidden"}">
                <img id="style-cover-img" src="${escapeHtml(coverUrl || "")}" alt="封面预览" class="rounded border bg-white p-1 h-16 w-auto object-contain shadow-sm">
                <button type="button" id="style-cover-remove-btn" class="text-sm text-red-600 hover:underline">删除封面图</button>
              </div>
              <div id="style-cover-upload-area" class="${coverUrl ? "hidden" : "block"}">
                <input type="file" id="style-cover-upload" accept="image/*" class="w-full mt-2 text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-gray-200 file:text-gray-700 hover:file:bg-gray-300" />
                <p class="text-xs text-gray-500 mt-2 ml-1">建议尺寸 842 x 595px (A4横版), 大小不超过2M。</p>
              </div>
            </div>
          </div>

          <div>
            <label class="block text-sm font-bold text-gray-700 mb-2">礼簿页背景图</label>
            <div id="style-bg-preview-area" class="${bgUrl ? "flex" : "hidden"} items-center gap-4 transition-all">
              <img id="style-bg-img" src="${escapeHtml(bgUrl || "")}" alt="背景预览" class="rounded border bg-white p-1 h-16 w-auto object-contain shadow-sm">
              <button type="button" id="style-bg-remove-btn" class="text-sm text-red-600 hover:underline">删除背景图</button>
            </div>
            <div id="style-bg-upload-area" class="${bgUrl ? "hidden" : "block"} transition-all">
              <input type="file" id="style-bg-upload" accept="image/*" class="w-full mt-2 text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-gray-200 file:text-gray-700 hover:file:bg-gray-300" />
              <p class="text-xs text-gray-500 mt-2 ml-1">建议浅色底纹。A4横版, 建议尺寸 842 x 595px，大小不超过10M。</p>
            </div>
          </div>
        </div>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div class="flex gap-2 text-sm items-center flex-wrap">
          <label class="block text-sm font-bold text-gray-700">礼簿附页选项：</label>
          <label class="flex items-center"><input type="checkbox" id="style-print-cover" class="w-4 h-4 themed-ring rounded mr-1" ${printOptions.printCover ? "checked" : ""}><span>封面</span></label>
          <label class="flex items-center"><input type="checkbox" id="style-show-cover-title" class="w-4 h-4 themed-ring rounded mr-1" ${printOptions.showCoverTitle ? "checked" : ""}><span>封面标题</span></label>
          <label class="flex items-center"><input type="checkbox" id="style-print-appendix" class="w-4 h-4 themed-ring rounded mr-1" ${printOptions.printAppendix ? "checked" : ""}><span>备注附录</span></label>
          <label class="flex items-center"><input type="checkbox" id="style-print-summary" class="w-4 h-4 themed-ring rounded mr-1" ${printOptions.printSummary ? "checked" : ""}><span>总计页</span></label>
          <label class="flex items-center"><input type="checkbox" id="style-print-end-page" class="w-4 h-4 themed-ring rounded mr-1" ${printOptions.printEndPage ? "checked" : ""}><span>封底</span></label>
        </div>
        <div class="flex gap-2 text-sm items-center">
          <label class="block text-sm font-bold text-gray-700 mr-1">礼簿每页显示条数:</label>
          <div class="flex items-center gap-2">
            <input type="number" id="style-items-per-page" min="${CONFIG.MIN_ITEMS_PER_PAGE}" max="${CONFIG.MAX_ITEMS_PER_PAGE}" step="1" value="${getItemsPerPage(event)}"
              class="w-14 p-2 border border-gray-300 rounded themed-ring text-center font-bold bg-white">
            <span class="text-xs text-gray-500">范围 ${CONFIG.MIN_ITEMS_PER_PAGE}-${CONFIG.MAX_ITEMS_PER_PAGE}（建议 10-20）</span>
          </div>
        </div>
      </div>

      <div class="flex gap-3 text-sm items-center flex-wrap">
        <label class="block text-sm font-bold text-gray-700">备注小字显示：</label>
        <label class="flex items-center"><input type="checkbox" id="style-show-address" class="w-4 h-4 themed-ring rounded mr-1" ${remarkDisplay.address ? "checked" : ""}><span>地址</span></label>
        <label class="flex items-center"><input type="checkbox" id="style-show-relation" class="w-4 h-4 themed-ring rounded mr-1" ${remarkDisplay.relation ? "checked" : ""}><span>关系</span></label>
        <label class="flex items-center"><input type="checkbox" id="style-show-phone" class="w-4 h-4 themed-ring rounded mr-1" ${remarkDisplay.phone ? "checked" : ""}><span>电话</span></label>
        <span class="text-xs text-gray-500">（取消勾选即不显示）</span>
      </div>

      <div>
        <div class="flex justify-between items-center mb-3 pb-2 border-b">
          <h3 class="font-bold text-gray-800 text-sm">礼簿字体与颜色</h3>
          <div class="flex gap-2">
            <button type="button" id="reset-style-btn" class="text-xs border border-gray-300 bg-white hover:bg-gray-100 text-gray-700 px-3 py-1.5 rounded shadow-sm transition-colors flex items-center">
              <i class="ri-refresh-line mr-1"></i>恢复默认
            </button>
            ${
              hasLocalFontsApi()
                ? `<button type="button" id="load-local-fonts-btn" class="text-xs themed-button-primary px-3 py-1.5 rounded shadow-sm transition-colors flex items-center"><i class="ri-font-size mr-1"></i>使用本地字体</button>`
                : ""
            }
          </div>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">${textStyleHtml}</div>
        ${
          hasLocalFontsApi()
            ? ""
            : `<p class="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded px-3 py-2 mt-3">当前浏览器或访问地址不支持读取系统本地字体（需在 localhost / HTTPS 下使用 Chrome/Edge），无法选择自定义本地字体或 PDF 缺字兜底字体。</p>`
        }
        <div class="mt-3 p-3 rounded border border-gray-200 bg-gray-50 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <label for="style-pdf-fallback-font" class="block text-xs font-bold text-gray-700">PDF 导出缺字兜底字体</label>
            <p class="text-xs text-gray-500 mt-0.5">内置精简字体缺字（如繁体字、生僻字）时优先使用此本地字体补全。</p>
          </div>
          <div class="flex items-center gap-2 shrink-0 sm:min-w-[260px]">
            ${buildFontSelectHtml("pdfFallback", pdfFallbackFont, cachedFonts, {
              id: "style-pdf-fallback-font",
              label: "",
              defaultLabel: "不使用（仅默认字体）",
            })}
            ${
              hasLocalFontsApi() && cachedFonts.length === 0
                ? `<button type="button" id="load-fallback-font-btn" class="text-xs border border-gray-300 bg-white hover:bg-gray-100 text-gray-700 px-2.5 py-2 rounded whitespace-nowrap">加载字体</button>`
                : ""
            }
          </div>
        </div>
      </div>
    </div>`;

  const { contentEl } = modal.open({
    title: "礼簿样式设置",
    content,
    size: "lg",
    onCleanup: () => previewUrls.forEach(revokeObjectUrl),
    actions: [
      { text: "取消", className: "themed-button-secondary border px-4 py-2 rounded", role: "secondary" },
      {
        text: "保存设置",
        className: "themed-button-primary px-6 py-2 rounded font-bold",
        role: "primary",
        keepOpen: true,
        handler: async () => {
          const styleValues = {};
          for (const cfg of STYLE_FIELD_CONFIGS) {
            const fontSel = contentEl.querySelector(`select[data-field="${cfg.key}"][data-prop="font"]`);
            if (cfg.kind === "page-info") {
              styleValues[cfg.key] = {
                themeColor: contentEl.querySelector(`input[data-field="${cfg.key}"][data-prop="themeColor"]`)?.value || "",
                baseColor: contentEl.querySelector(`input[data-field="${cfg.key}"][data-prop="baseColor"]`)?.value || "",
                font: fontSel?.value || "",
              };
            } else {
              styleValues[cfg.key] = {
                size: contentEl.querySelector(`input[data-field="${cfg.key}"][data-prop="size"]`)?.value || "",
                color: contentEl.querySelector(`input[data-field="${cfg.key}"][data-prop="color"]`)?.value || "",
                font: fontSel?.value || "",
              };
            }
          }

          styleValues.pdfFallback = {
            font: contentEl.querySelector("#style-pdf-fallback-font")?.value || "",
          };
          styleValues.remarkDisplay = {
            address: Boolean(contentEl.querySelector("#style-show-address")?.checked),
            relation: Boolean(contentEl.querySelector("#style-show-relation")?.checked),
            phone: Boolean(contentEl.querySelector("#style-show-phone")?.checked),
          };

          const res = await styleService.saveStyleSettings({
            bgFile: contentEl.querySelector("#style-bg-upload")?.files[0] || null,
            bgRemoved: contentEl.querySelector("#style-bg-preview-area").classList.contains("hidden"),
            coverFile: contentEl.querySelector("#style-cover-upload")?.files[0] || null,
            coverRemoved: contentEl.querySelector("#style-cover-preview-area").classList.contains("hidden"),
            coverCustom: contentEl.querySelector("#style-cover-toggle").checked,
            printOptions: {
              printCover: contentEl.querySelector("#style-print-cover").checked,
              showCoverTitle: contentEl.querySelector("#style-show-cover-title").checked,
              printAppendix: contentEl.querySelector("#style-print-appendix").checked,
              printSummary: contentEl.querySelector("#style-print-summary").checked,
              printEndPage: contentEl.querySelector("#style-print-end-page").checked,
            },
            styleValues,
            itemsPerPage: contentEl.querySelector("#style-items-per-page").value,
          });

          if (res.ok) {
            modal.close();
            notify("样式及打印设置已保存", "success");
          } else if (res.error) {
            notify(res.error, "error");
          }
        },
      },
    ],
  });

  const bindImagePicker = (prefix) => {
    const uploadInput = contentEl.querySelector(`#${prefix}-upload`);
    const previewArea = contentEl.querySelector(`#${prefix}-preview-area`);
    const uploadArea = contentEl.querySelector(`#${prefix}-upload-area`);
    const previewImg = contentEl.querySelector(`#${prefix}-img`);
    const removeBtn = contentEl.querySelector(`#${prefix}-remove-btn`);

    uploadInput?.addEventListener("change", () => {
      const file = uploadInput.files?.[0];
      if (!file) return;
      const objUrl = URL.createObjectURL(file);
      previewUrls.push(objUrl);
      previewImg.src = objUrl;
      previewArea.classList.remove("hidden");
      previewArea.classList.add("flex");
      uploadArea.classList.add("hidden");
    });

    removeBtn?.addEventListener("click", () => {
      previewImg.src = "";
      uploadInput.value = "";
      previewArea.classList.add("hidden");
      previewArea.classList.remove("flex");
      uploadArea.classList.remove("hidden");
    });
  };

  bindImagePicker("style-cover");
  bindImagePicker("style-bg");

  const coverToggle = contentEl.querySelector("#style-cover-toggle");
  const coverSection = contentEl.querySelector("#style-cover-section");
  coverToggle?.addEventListener("change", () => {
    coverSection.classList.toggle("hidden", !coverToggle.checked);
  });

  contentEl.querySelectorAll('input[type="color"]').forEach((input) => {
    input.addEventListener("input", () => {
      const parent = input.parentElement;
      if (!parent) return;
      const preview = parent.querySelector(".color-preview");
      const text = parent.querySelector(".color-text");
      if (preview) preview.style.backgroundColor = input.value;
      if (text) text.textContent = input.value;
    });
  });

  contentEl.querySelector("#reset-style-btn")?.addEventListener("click", () => {
    for (const cfg of STYLE_FIELD_CONFIGS) {
      const def = defaults[cfg.key];
      if (cfg.kind === "page-info") {
        const themeInp = contentEl.querySelector(`input[data-field="${cfg.key}"][data-prop="themeColor"]`);
        const baseInp = contentEl.querySelector(`input[data-field="${cfg.key}"][data-prop="baseColor"]`);
        if (themeInp) {
          themeInp.value = def.themeColor;
          themeInp.dispatchEvent(new Event("input"));
        }
        if (baseInp) {
          baseInp.value = def.baseColor;
          baseInp.dispatchEvent(new Event("input"));
        }
      } else {
        const sizeInp = contentEl.querySelector(`input[data-field="${cfg.key}"][data-prop="size"]`);
        const colorInp = contentEl.querySelector(`input[data-field="${cfg.key}"][data-prop="color"]`);
        if (sizeInp) sizeInp.value = String(def.size);
        if (colorInp) {
          colorInp.value = def.color;
          colorInp.dispatchEvent(new Event("input"));
        }
      }
    }
    contentEl.querySelectorAll('select[data-prop="font"]').forEach((sel) => {
      sel.value = "";
    });
    for (const id of ["#style-show-address", "#style-show-relation", "#style-show-phone"]) {
      const cb = contentEl.querySelector(id);
      if (cb) cb.checked = true;
    }
    notify("已重置默认值 (需点击保存生效)", "info");
  });

  // 原地刷新字体下拉框，保留弹窗中尚未保存的其他修改
  const handleLoadLocalFonts = async () => {
    try {
      const fonts = await styleService.loadLocalFonts();
      contentEl.querySelectorAll('select[data-prop="font"]').forEach((sel) => {
        const prevValue = sel.value;
        sel.disabled = fonts.length === 0;
        const fragment = document.createDocumentFragment();
        const defOpt = document.createElement("option");
        defOpt.value = "";
        defOpt.textContent = sel.dataset.defaultLabel || "系统默认字体";
        fragment.appendChild(defOpt);
        for (const f of fonts) {
          const opt = document.createElement("option");
          opt.value = f.postscriptName;
          opt.style.fontFamily = `'${f.family}', sans-serif`;
          opt.textContent = f.fullName || f.family;
          if (f.postscriptName === prevValue) opt.selected = true;
          fragment.appendChild(opt);
        }
        sel.replaceChildren(fragment);
      });
      if (fonts.length > 0) {
        contentEl.querySelector("#load-fallback-font-btn")?.classList.add("hidden");
      }
      notify(`已加载 ${fonts.length} 种字体`, "success");
    } catch {
      notify("字体加载取消或不支持", "info");
    }
  };

  contentEl.querySelector("#load-local-fonts-btn")?.addEventListener("click", handleLoadLocalFonts);
  contentEl.querySelector("#load-fallback-font-btn")?.addEventListener("click", handleLoadLocalFonts);
}

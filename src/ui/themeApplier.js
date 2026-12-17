import { DEFAULT_THEME_ID, getTheme } from "../config/themes.js";
import { getItemsPerPage } from "../domain/event.js";
import { formatCssFontFamily, resolveFieldFontFamily, STYLE_FIELD_CONFIGS } from "../domain/style.js";
import { revokeObjectUrl } from "../shared/download.js";

/**
 * 主题与自定义礼簿样式应用器（自动回收旧封面/背景的 Blob URL，防止内存泄漏）
 */
export class ThemeApplier {
  /**
   * @param {{ assetCache: import("../infra/imageCache.js").EventAssetCache, localFonts: import("../infra/localFonts.js").LocalFontsAdapter, baseBodyClass: string }} deps
   */
  constructor({ assetCache, localFonts, baseBodyClass }) {
    this.assetCache = assetCache;
    this.localFonts = localFonts;
    this.baseBodyClass = baseBodyClass;
    /** @type {string|null} */
    this.activeBgUrl = null;
    /** @type {string|null} */
    this.activeCoverUrl = null;
    /** @type {Map<string, HTMLImageElement>} 保留已预加载的主题图片引用，避免重复请求或被 GC 中断 */
    this.preloadedThemeImages = new Map();
    this._applyToken = 0;
  }

  applyTheme(themeId) {
    const resolvedId = themeId || DEFAULT_THEME_ID;
    document.body.className = `${this.baseBodyClass} ${resolvedId}`.trim();
    this._preloadThemeAssets(resolvedId);
  }

  /**
   * 按当前主题后台预加载并解码打印所需的背景/封面/封底图（仅加载当前主题，避免浪费其他主题流量）
   * @param {string} themeId
   */
  _preloadThemeAssets(themeId) {
    if (typeof Image === "undefined") return;
    const assets = getTheme(themeId).assets;
    for (const url of [assets.pageBg, assets.coverFront, assets.coverBack]) {
      if (!url || this.preloadedThemeImages.has(url)) continue;
      const img = new Image();
      img.onload = () => img.decode?.().catch(() => {});
      img.onerror = () => this.preloadedThemeImages.delete(url);
      img.src = url;
      this.preloadedThemeImages.set(url, img);
    }
  }

  /**
   * 应用当前事项的每页列数、CSS 变量及自定义封面/背景图
   * @param {object|null} event
   */
  async applyEventStyle(event) {
    const token = ++this._applyToken;
    const root = document.documentElement;

    if (!event) {
      this.resetCustomStyle();
      return;
    }

    const customStyle = event.customStyle || {};
    const runtimeFonts = this.localFonts.getFamilyMap();

    root.style.setProperty("--gift-grid-columns", String(getItemsPerPage(event)));

    for (const { key, kind, cssPrefix } of STYLE_FIELD_CONFIGS) {
      if (kind === "page-info") {
        const pInfo = customStyle.pageInfo || {};
        this._setOrRemove(root, "--custom-print-theme-color", pInfo.themeColor);
        this._setOrRemove(root, "--custom-print-base-color", pInfo.baseColor);
        const family = resolveFieldFontFamily(customStyle, "pageInfo", runtimeFonts);
        this._setOrRemove(root, "--custom-print-base-font", formatCssFontFamily(family));
      } else {
        const cfg = customStyle[key] || {};
        this._setOrRemove(root, `--custom-${cssPrefix}-size`, cfg.size ? `${cfg.size}px` : null);
        this._setOrRemove(root, `--custom-${cssPrefix}-color`, cfg.color);
        const family = resolveFieldFontFamily(customStyle, key, runtimeFonts);
        this._setOrRemove(root, `--custom-${cssPrefix}-font`, formatCssFontFamily(family));
      }
    }

    const [bgUrl, coverUrl] = await Promise.all([
      this.assetCache.getBackgroundUrl(event.id),
      event.coverType === "custom" ? this.assetCache.getCoverUrl(event.id) : Promise.resolve(null),
    ]);

    // 防止快速切换事项导致旧异步结果覆盖新样式
    if (token !== this._applyToken) {
      revokeObjectUrl(bgUrl);
      revokeObjectUrl(coverUrl);
      return;
    }

    revokeObjectUrl(this.activeBgUrl);
    this.activeBgUrl = bgUrl;
    if (bgUrl) {
      const preload = new Image();
      preload.onload = () => preload.decode?.().catch(() => {});
      preload.src = bgUrl;
      this.activeBgImg = preload;
      root.style.setProperty("--custom-bg-image", `url("${bgUrl}")`);
    } else {
      this.activeBgImg = null;
      root.style.removeProperty("--custom-bg-image");
    }

    revokeObjectUrl(this.activeCoverUrl);
    this.activeCoverUrl = coverUrl;
    if (coverUrl) {
      const preload = new Image();
      preload.onload = () => preload.decode?.().catch(() => {});
      preload.src = coverUrl;
      this.activeCoverImg = preload;
      root.style.setProperty("--custom-cover-image", `url("${coverUrl}")`);
    } else {
      this.activeCoverImg = null;
      root.style.removeProperty("--custom-cover-image");
    }
  }

  resetCustomStyle() {
    this._applyToken++;
    const root = document.documentElement;
    revokeObjectUrl(this.activeBgUrl);
    revokeObjectUrl(this.activeCoverUrl);
    this.activeBgUrl = null;
    this.activeCoverUrl = null;
    this.activeBgImg = null;
    this.activeCoverImg = null;

    const props = [
      "--gift-grid-columns",
      "--custom-bg-image",
      "--custom-cover-image",
      "--custom-print-theme-color",
      "--custom-print-base-color",
      "--custom-print-base-font",
    ];
    for (const { kind, cssPrefix } of STYLE_FIELD_CONFIGS) {
      if (kind !== "page-info") {
        props.push(`--custom-${cssPrefix}-size`, `--custom-${cssPrefix}-color`, `--custom-${cssPrefix}-font`);
      }
    }
    for (const prop of props) {
      root.style.removeProperty(prop);
    }
  }

  _setOrRemove(root, prop, value) {
    if (value) root.style.setProperty(prop, value);
    else root.style.removeProperty(prop);
  }
}

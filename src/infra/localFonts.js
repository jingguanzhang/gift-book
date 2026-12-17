import { hasLocalFontsApi } from "../shared/env.js";

/**
 * 本地字体访问封装（会话级内存缓存，避免重复调用 queryLocalFonts 且不再写入 IndexedDB）
 */
export class LocalFontsAdapter {
  constructor() {
    /** @type {Array<{ postscriptName: string, family: string, fullName: string, _handle: any }>|null} */
    this.cachedFonts = null;
    /** @type {Map<string, string>} postscriptName -> family */
    this.familyMap = new Map();
    /** @type {Promise<Array<any>>|null} */
    this.pendingQuery = null;
  }

  isSupported() {
    return hasLocalFontsApi();
  }

  getCachedList() {
    return this.cachedFonts || [];
  }

  getFamilyMap() {
    return this.familyMap;
  }

  /**
   * 查询并缓存本地字体列表（并发调用复用同一个 Promise）
   * @param {{ forceRefresh?: boolean }} [options]
   */
  async loadFonts({ forceRefresh = false } = {}) {
    if (!this.isSupported()) return [];
    if (this.cachedFonts && !forceRefresh) return this.cachedFonts;
    if (this.pendingQuery && !forceRefresh) return this.pendingQuery;

    this.pendingQuery = window
      .queryLocalFonts()
      .then((rawFonts) => {
        this.familyMap.clear();
        this.cachedFonts = rawFonts.map((f) => {
          const entry = {
            postscriptName: f.postscriptName,
            family: f.family,
            fullName: f.fullName || f.family,
            _handle: f,
          };
          this.familyMap.set(entry.postscriptName, entry.family);
          return entry;
        });
        return this.cachedFonts;
      })
      .finally(() => {
        this.pendingQuery = null;
      });

    return this.pendingQuery;
  }

  /**
   * 批量读取指定 postscriptName 的字体二进制字节（只查询一次系统字体列表）
   * @param {Record<string, string|null>} fontNameMap
   * @returns {Promise<Record<string, Uint8Array|null>>}
   */
  async loadFontBytesMap(fontNameMap) {
    /** @type {Record<string, Uint8Array|null>} */
    const result = {};
    const neededNames = new Set(Object.values(fontNameMap).filter(Boolean));
    for (const key of Object.keys(fontNameMap)) {
      result[key] = null;
    }
    if (neededNames.size === 0 || !this.isSupported()) return result;

    let fonts;
    try {
      fonts = await this.loadFonts();
    } catch (error) {
      console.warn("[LocalFonts] 读取系统字体列表失败:", error);
      return result;
    }

    /** @type {Map<string, Uint8Array|null>} */
    const bytesByName = new Map();
    await Promise.all(
      Array.from(neededNames).map(async (psName) => {
        const matched = fonts.find((f) => f.postscriptName === psName);
        if (!matched?._handle?.blob) return;
        try {
          const blob = await matched._handle.blob();
          const buffer = await blob.arrayBuffer();
          bytesByName.set(psName, new Uint8Array(buffer));
        } catch (error) {
          console.warn(`[LocalFonts] 加载字体字节失败: ${psName}`, error);
        }
      })
    );

    for (const [key, psName] of Object.entries(fontNameMap)) {
      if (psName && bytesByName.has(psName)) {
        result[key] = bytesByName.get(psName);
      }
    }
    return result;
  }
}

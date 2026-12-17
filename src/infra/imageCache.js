import { CONFIG, STORAGE_KEYS } from "../config/constants.js";
import { hasCacheApi } from "../shared/env.js";

/**
 * 统一 CacheStorage 图片缓存（主屏封面/背景与副屏收款码共用）
 */
class ImageCacheStore {
  /**
   * @param {string} cacheName
   */
  constructor(cacheName) {
    this.cacheName = cacheName;
  }

  /**
   * 保存图片（先 await 删除旧键，避免竞态；按调用方指定上限校验体积）
   * @param {string} key
   * @param {File|Blob} file
   * @param {number} [maxSize]
   * @returns {Promise<{ ok: boolean, reason?: string }>}
   */
  async save(key, file, maxSize = CONFIG.MAX_COVER_SIZE) {
    if (!hasCacheApi()) {
      return { ok: false, reason: "当前环境不支持缓存存储（请使用 localhost / 127.0.0.1 或 HTTPS 访问）。" };
    }
    if (!file) {
      return { ok: false, reason: "未选择图片文件。" };
    }
    if (maxSize > 0 && file.size > maxSize) {
      const limitMb = Math.round((maxSize / (1024 * 1024)) * 10) / 10;
      return { ok: false, reason: `图片体积超过 ${limitMb}MB 限制。` };
    }

    try {
      const cache = await caches.open(this.cacheName);
      await cache.delete(key);
      await cache.put(
        key,
        new Response(file, {
          headers: {
            "Content-Type": file.type || "application/octet-stream",
            "Content-Length": String(file.size),
          },
        })
      );
      return { ok: true };
    } catch (error) {
      console.error("[ImageCache] 保存失败:", key, error);
      return { ok: false, reason: "图片保存失败，请检查浏览器存储空间。" };
    }
  }

  /**
   * 读取为 Blob
   * @param {string} key
   * @returns {Promise<Blob|null>}
   */
  async getBlob(key) {
    if (!hasCacheApi()) return null;
    try {
      const cache = await caches.open(this.cacheName);
      const response = await cache.match(key);
      return response ? await response.blob() : null;
    } catch (error) {
      console.error("[ImageCache] 读取失败:", key, error);
      return null;
    }
  }

  /**
   * 读取为 Object URL（调用方负责在不再使用时 revokeObjectUrl）
   * @param {string} key
   * @returns {Promise<string|null>}
   */
  async getUrl(key) {
    const blob = await this.getBlob(key);
    return blob ? URL.createObjectURL(blob) : null;
  }

  /**
   * 删除指定键
   * @param {string} key
   */
  async delete(key) {
    if (!hasCacheApi()) return;
    try {
      const cache = await caches.open(this.cacheName);
      await cache.delete(key);
    } catch (error) {
      console.error("[ImageCache] 删除失败:", key, error);
    }
  }
}

/** 事项图片缓存（封面图/背景图，键名与旧版保持一致） */
export class EventAssetCache {
  constructor() {
    this.store = new ImageCacheStore(STORAGE_KEYS.ASSETS_CACHE);
  }

  _coverKey(eventId) {
    return `/event-cover-${eventId}`;
  }

  _bgKey(eventId) {
    return `/event-background-${eventId}`;
  }

  saveCover(eventId, file) {
    return this.store.save(this._coverKey(eventId), file, CONFIG.MAX_COVER_SIZE);
  }

  getCoverUrl(eventId) {
    return this.store.getUrl(this._coverKey(eventId));
  }

  deleteCover(eventId) {
    return this.store.delete(this._coverKey(eventId));
  }

  saveBackground(eventId, file) {
    return this.store.save(this._bgKey(eventId), file, CONFIG.MAX_BG_SIZE);
  }

  getBackgroundUrl(eventId) {
    return this.store.getUrl(this._bgKey(eventId));
  }

  deleteBackground(eventId) {
    return this.store.delete(this._bgKey(eventId));
  }

  async deleteAllForEvent(eventId) {
    await Promise.all([this.deleteCover(eventId), this.deleteBackground(eventId)]);
  }
}

/** 副屏收款码缓存（键名与旧版保持一致） */
export class GuestQrCache {
  constructor() {
    this.store = new ImageCacheStore(STORAGE_KEYS.GUEST_QR_CACHE);
  }

  save(key, file) {
    return this.store.save(key, file, CONFIG.MAX_BG_SIZE);
  }

  getUrl(key) {
    return this.store.getUrl(key);
  }

  delete(key) {
    return this.store.delete(key);
  }
}

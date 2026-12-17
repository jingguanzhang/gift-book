import { CONFIG, STORAGE_KEYS } from "../config/constants.js";
import { stripLegacyLocalFonts } from "../domain/event.js";

/**
 * 当前事项会话存储（sessionStorage）
 * 注：为保持与旧版一致的刷新自动恢复体验，沿用原存储结构（基于 passwordHash 混淆密码，
 * 如需更高安全性可在后续版本改为仅驻留内存并在刷新后重新解锁）。
 */
export class SessionStorage {
  /**
   * @param {import("./crypto.js").CryptoAdapter} crypto
   */
  constructor(crypto) {
    this.crypto = crypto;
  }

  save(event, password) {
    try {
      const compactEvent = stripLegacyLocalFonts(event);
      const encryptedPassword = this.crypto.encryptRaw(password, event.passwordHash);
      sessionStorage.setItem(STORAGE_KEYS.SESSION, JSON.stringify({ event: compactEvent, encryptedPassword }));
    } catch (error) {
      console.error("[SessionStorage] 会话存储失败:", error);
    }
  }

  /**
   * @returns {{ event: object, password: string } | null}
   */
  load() {
    const raw = sessionStorage.getItem(STORAGE_KEYS.SESSION);
    if (!raw) return null;
    try {
      const { event, encryptedPassword } = JSON.parse(raw);
      if (!event?.passwordHash || !encryptedPassword) {
        this.clear();
        return null;
      }
      const password = this.crypto.decryptRaw(encryptedPassword, event.passwordHash);
      if (!password) {
        this.clear();
        return null;
      }
      return { event, password };
    } catch (error) {
      console.error("[SessionStorage] 会话读取失败:", error);
      this.clear();
      return null;
    }
  }

  clear() {
    sessionStorage.removeItem(STORAGE_KEYS.SESSION);
  }

  hasEndedNotified(eventId) {
    return Boolean(sessionStorage.getItem(`${STORAGE_KEYS.EVENT_ENDED_PREFIX}${eventId}`));
  }

  markEndedNotified(eventId) {
    sessionStorage.setItem(`${STORAGE_KEYS.EVENT_ENDED_PREFIX}${eventId}`, "true");
  }

  hasPrintSetupShown(eventId) {
    return Boolean(sessionStorage.getItem(`${STORAGE_KEYS.PRINT_SETUP_PREFIX}${eventId}`));
  }

  markPrintSetupShown(eventId) {
    sessionStorage.setItem(`${STORAGE_KEYS.PRINT_SETUP_PREFIX}${eventId}`, "true");
  }
}

/**
 * 管理员密码短时免密缓存（localStorage，默认 5 分钟）
 */
export class PasswordCache {
  /**
   * @param {import("./crypto.js").CryptoAdapter} crypto
   * @param {number} [durationMinutes]
   */
  constructor(crypto, durationMinutes = CONFIG.PASSWORD_CACHE_DURATION) {
    this.crypto = crypto;
    this.durationMinutes = durationMinutes;
  }

  _key(eventId) {
    return `${STORAGE_KEYS.PASSWORD_CACHE_PREFIX}${eventId}`;
  }

  store(eventId, password, passwordHash) {
    try {
      const encrypted = this.crypto.encryptRaw(password, passwordHash);
      const expireTime = Date.now() + this.durationMinutes * 60 * 1000;
      localStorage.setItem(this._key(eventId), JSON.stringify({ encrypted, expireTime }));
    } catch (error) {
      console.error("[PasswordCache] 密码缓存失败:", error);
    }
  }

  retrieve(eventId, passwordHash) {
    try {
      const cached = localStorage.getItem(this._key(eventId));
      if (!cached) return null;
      const { encrypted, expireTime } = JSON.parse(cached);
      if (Date.now() > expireTime) {
        localStorage.removeItem(this._key(eventId));
        return null;
      }
      return this.crypto.decryptRaw(encrypted, passwordHash) || null;
    } catch (error) {
      console.error("[PasswordCache] 密码缓存读取失败:", error);
      return null;
    }
  }

  clear(eventId) {
    localStorage.removeItem(this._key(eventId));
  }
}

/**
 * 副屏本地展示设置（localStorage）
 */
export const GuestSettingsStorage = {
  get() {
    const defaults = { layout: "hidden", customText: "" };
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.GUEST_SETTINGS);
      return raw ? { ...defaults, ...JSON.parse(raw) } : defaults;
    } catch (error) {
      console.error("[GuestSettingsStorage] 读取失败:", error);
      return defaults;
    }
  },

  save(patch) {
    try {
      const next = { ...this.get(), ...patch };
      localStorage.setItem(STORAGE_KEYS.GUEST_SETTINGS, JSON.stringify(next));
    } catch (error) {
      console.error("[GuestSettingsStorage] 保存失败:", error);
    }
  },
};

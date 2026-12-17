import { CONFIG } from "../config/constants.js";

/**
 * 管理员密码核验与短时免密服务（通过注入 promptPassword 回调与弹窗解耦）
 */
export class AuthService {
  /**
   * @param {{
   *   store: import("../core/store.js").Store,
   *   crypto: import("../infra/crypto.js").CryptoAdapter,
   *   passwordCache: import("../infra/storage.js").PasswordCache,
   *   promptPassword: (opts: { title: string, message: string, allowCache: boolean, cacheMinutes: number }) => Promise<{ password: string, remember: boolean } | null>,
   *   notify: (msg: string, type?: "info"|"success"|"error") => void,
   * }} deps
   */
  constructor({ store, crypto, passwordCache, promptPassword, notify }) {
    this.store = store;
    this.crypto = crypto;
    this.passwordCache = passwordCache;
    this.promptPassword = promptPassword;
    this.notify = notify;
  }

  /**
   * 校验管理员密码，成功返回明文密码，取消或错误返回 null
   * @param {{ title: string, message?: string, expectedHash?: string|null, forceVerify?: boolean, eventId?: number|null }} options
   * @returns {Promise<string|null>}
   */
  async verify({ title, message = "", expectedHash = null, forceVerify = false, eventId = null }) {
    const currentEvent = this.store.get("currentEvent");
    const targetHash = expectedHash || currentEvent?.passwordHash;
    const targetEventId = eventId ?? currentEvent?.id;
    if (!targetHash) return null;

    if (!forceVerify && targetEventId != null) {
      const cached = this.passwordCache.retrieve(targetEventId, targetHash);
      if (cached && this.crypto.hash(cached) === targetHash) {
        return cached;
      }
    }

    const input = await this.promptPassword({
      title,
      message,
      allowCache: !forceVerify,
      cacheMinutes: CONFIG.PASSWORD_CACHE_DURATION,
    });

    if (!input) return null;

    if (this.crypto.hash(input.password) !== targetHash) {
      this.notify("密码错误，请重新输入。", "error");
      return null;
    }

    if (!forceVerify && input.remember && targetEventId != null) {
      this.passwordCache.store(targetEventId, input.password, targetHash);
    }

    return input.password;
  }

  clearCache(eventId) {
    if (eventId != null) {
      this.passwordCache.clear(eventId);
    }
  }
}

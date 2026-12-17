/**
 * CryptoJS 适配层（隔离第三方全局对象，便于后续替换实现）
 */
export class CryptoAdapter {
  /**
   * 将任意可 JSON 序列化对象 AES 加密
   * @param {any} data
   * @param {string} key
   * @returns {string}
   */
  encrypt(data, key) {
    return window.CryptoJS.AES.encrypt(JSON.stringify(data), key).toString();
  }

  /**
   * 解密并 JSON.parse，失败返回 null
   * @param {string} ciphertext
   * @param {string} key
   * @returns {any|null}
   */
  decrypt(ciphertext, key) {
    try {
      const bytes = window.CryptoJS.AES.decrypt(ciphertext, key);
      const utf8 = bytes.toString(window.CryptoJS.enc.Utf8);
      if (!utf8) return null;
      return JSON.parse(utf8);
    } catch {
      return null;
    }
  }

  /**
   * 原始字符串 AES 加密（用于兼容旧版 SessionStorage / PasswordCache 格式）
   */
  encryptRaw(text, key) {
    return window.CryptoJS.AES.encrypt(text, key).toString();
  }

  /**
   * 原始字符串 AES 解密
   */
  decryptRaw(ciphertext, key) {
    try {
      const bytes = window.CryptoJS.AES.decrypt(ciphertext, key);
      return bytes.toString(window.CryptoJS.enc.Utf8);
    } catch {
      return "";
    }
  }

  /**
   * SHA-256 哈希
   * @param {string} password
   * @returns {string}
   */
  hash(password) {
    return window.CryptoJS.SHA256(password).toString();
  }
}

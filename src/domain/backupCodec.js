import { base64ToBytes, bytesToBase64 } from "../shared/download.js";

/**
 * 二进制加密备份格式常量（v1）
 * [0..3]: "EGLB" (0x45 0x47 0x4C 0x42)
 * [4]:    版本号 (0x01)
 * [5..7]: 保留字节 (0x00)
 * [8..]:  Base64 解码后的 AES 密文字节流
 */
export const BACKUP_MAGIC = Object.freeze([0x45, 0x47, 0x4c, 0x42]);
export const BACKUP_VERSION = 0x01;
export const BACKUP_HEADER_LENGTH = 8;

/**
 * 将明文 payload 编码为兼容旧版 v1 的 EGLB 二进制字节流
 * 注：旧版通过 CryptoService.encrypt(JSON.stringify(payload), pwd) 做了双重 JSON 序列化，
 * 这里保持一致以确保可被旧版程序读取。
 * @param {object} payload
 * @param {string} password
 * @param {{ encrypt: (data: any, key: string) => string }} crypto
 * @returns {Uint8Array}
 */
export function encodeBinaryBackup(payload, password, crypto) {
  const encryptedBase64 = crypto.encrypt(JSON.stringify(payload), password);
  const payloadBytes = base64ToBytes(encryptedBase64);

  const header = new Uint8Array(BACKUP_HEADER_LENGTH);
  header.set(BACKUP_MAGIC, 0);
  header[4] = BACKUP_VERSION;

  const output = new Uint8Array(BACKUP_HEADER_LENGTH + payloadBytes.length);
  output.set(header, 0);
  output.set(payloadBytes, BACKUP_HEADER_LENGTH);
  return output;
}

/**
 * 校验并拆分 EGLB 二进制备份头与密文 Base64
 * @param {Uint8Array} fileBytes
 * @returns {{ ok: true, version: number, encryptedBase64: string } | { ok: false, error: string }}
 */
export function parseBinaryBackupHeader(fileBytes) {
  if (!(fileBytes instanceof Uint8Array) || fileBytes.length < BACKUP_HEADER_LENGTH) {
    return { ok: false, error: "文件格式错误：文件过小。" };
  }

  for (let i = 0; i < BACKUP_MAGIC.length; i++) {
    if (fileBytes[i] !== BACKUP_MAGIC[i]) {
      return { ok: false, error: "文件格式错误：不是有效的备份文件。" };
    }
  }

  const version = fileBytes[4];
  if (version > BACKUP_VERSION) {
    return { ok: false, error: `文件版本 (v${version}) 过高，当前系统最高支持 v${BACKUP_VERSION}。` };
  }

  const encryptedBase64 = bytesToBase64(fileBytes.subarray(BACKUP_HEADER_LENGTH));
  return { ok: true, version, encryptedBase64 };
}

/**
 * 解密 EGLB 外层密文（同时兼容双重 JSON 序列化与单层 JSON 对象）
 * @param {string} encryptedBase64
 * @param {string} password
 * @param {{ decrypt: (cipher: string, key: string) => any }} crypto
 * @returns {object|null}
 */
export function decryptBinaryBackupPayload(encryptedBase64, password, crypto) {
  const decrypted = crypto.decrypt(encryptedBase64, password);
  if (!decrypted) return null;
  try {
    const parsed = typeof decrypted === "string" ? JSON.parse(decrypted) : decrypted;
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * 将备份中的礼金记录重加密为目标事项密码（修复跨密码导入后无法解密的缺陷）
 * @param {Array<object>} giftRecords
 * @param {string} sourcePassword 解密备份所使用的密码
 * @param {string} targetPassword 当前事项的密码
 * @param {number} targetEventId
 * @param {{ encrypt: (data: any, key: string) => string, decrypt: (cipher: string, key: string) => any }} crypto
 * @returns {{ ok: true, records: Array<object> } | { ok: false, error: string }}
 */
export function prepareImportedGiftRecords(giftRecords, sourcePassword, targetPassword, targetEventId, crypto) {
  const records = [];
  for (let i = 0; i < giftRecords.length; i++) {
    const record = giftRecords[i];
    if (!record) continue;

    let encryptedData = null;
    if (record.encryptedData) {
      if (sourcePassword === targetPassword) {
        // 校验可解密后再写入，避免损坏记录污染数据库
        const verified = crypto.decrypt(record.encryptedData, sourcePassword);
        if (!verified) {
          return { ok: false, error: `第 ${i + 1} 条礼金记录解密失败，导入已中止。` };
        }
        encryptedData = record.encryptedData;
      } else {
        const plain = crypto.decrypt(record.encryptedData, sourcePassword);
        if (!plain) {
          return { ok: false, error: `第 ${i + 1} 条礼金记录解密失败，导入已中止。` };
        }
        encryptedData = crypto.encrypt(plain, targetPassword);
      }
    } else if (record.data) {
      encryptedData = crypto.encrypt(record.data, targetPassword);
    }

    if (!encryptedData) continue;

    records.push({
      eventId: targetEventId,
      encryptedData,
      guestLevelWeight: record.guestLevelWeight ?? 0,
      levelUpdateTime: record.levelUpdateTime ?? 0,
    });
  }
  return { ok: true, records };
}

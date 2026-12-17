import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import vm from "node:vm";
import {
  BACKUP_HEADER_LENGTH,
  BACKUP_MAGIC,
  BACKUP_VERSION,
  decryptBinaryBackupPayload,
  encodeBinaryBackup,
  parseBinaryBackupHeader,
  prepareImportedGiftRecords,
} from "../src/domain/backupCodec.js";

// 加载仓库内真实 CryptoJS 验证兼容旧版 .bin v1
function loadCryptoJs() {
  const code = readFileSync(new URL("../vendor/crypto-js.min.js", import.meta.url), "utf8");
  const sandbox = { console, crypto: webcrypto };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  const CJS = sandbox.CryptoJS;
  return {
    encrypt: (data, key) => CJS.AES.encrypt(JSON.stringify(data), key).toString(),
    decrypt: (cipher, key) => {
      try {
        const str = CJS.AES.decrypt(cipher, key).toString(CJS.enc.Utf8);
        return str ? JSON.parse(str) : null;
      } catch {
        return null;
      }
    },
  };
}

describe("backupCodec EGLB .bin v1 编解码与跨密码重加密", () => {
  const crypto = loadCryptoJs();

  it("编码包含正确的 EGLB 文件头并可解密还原（兼容旧版双重 JSON）", () => {
    const payload = { version: 1, event: { name: "婚礼" }, gifts: [] };
    const bytes = encodeBinaryBackup(payload, "pwdA", crypto);

    assert.ok(bytes.length > BACKUP_HEADER_LENGTH);
    assert.deepEqual(Array.from(bytes.subarray(0, 4)), BACKUP_MAGIC);
    assert.equal(bytes[4], BACKUP_VERSION);

    const header = parseBinaryBackupHeader(bytes);
    assert.equal(header.ok, true);
    assert.equal(header.version, 1);

    // 验证外层确实是旧版双重 JSON 字符串
    const rawOuter = crypto.decrypt(header.encryptedBase64, "pwdA");
    assert.equal(typeof rawOuter, "string");

    // 错密码返回 null
    assert.equal(decryptBinaryBackupPayload(header.encryptedBase64, "wrong", crypto), null);
    // 正确密码还原对象
    assert.deepEqual(decryptBinaryBackupPayload(header.encryptedBase64, "pwdA", crypto), payload);
  });

  it("拒绝损坏文件头或过高版本", () => {
    assert.equal(parseBinaryBackupHeader(new Uint8Array([1, 2, 3])).ok, false);
    assert.equal(parseBinaryBackupHeader(new Uint8Array([0, 0, 0, 0, 1, 0, 0, 0, 9])).ok, false);
    assert.equal(parseBinaryBackupHeader(new Uint8Array([0x45, 0x47, 0x4c, 0x42, 0x02, 0, 0, 0, 9])).ok, false);
  });

  it("跨密码导入时使用目标事项密码重加密每条礼金记录", () => {
    const giftPlain = { name: "张三", amount: 888, type: "现金" };
    const recordsFromBackup = [
      { encryptedData: crypto.encrypt(giftPlain, "oldPwd"), guestLevelWeight: 2, levelUpdateTime: 123 },
      { data: { name: "李四", amount: 200, type: "微信" } },
    ];

    const res = prepareImportedGiftRecords(recordsFromBackup, "oldPwd", "newPwd", 42, crypto);
    assert.equal(res.ok, true);
    assert.equal(res.records.length, 2);
    assert.equal(res.records[0].eventId, 42);
    // 旧密码不能解密，新密码可以解密
    assert.equal(crypto.decrypt(res.records[0].encryptedData, "oldPwd"), null);
    assert.deepEqual(crypto.decrypt(res.records[0].encryptedData, "newPwd"), giftPlain);
    assert.deepEqual(crypto.decrypt(res.records[1].encryptedData, "newPwd"), { name: "李四", amount: 200, type: "微信" });
  });

  it("存在无法解密的损坏记录时中止导入", () => {
    const res = prepareImportedGiftRecords([{ encryptedData: "invalid-cipher" }], "pwd", "pwd", 1, crypto);
    assert.equal(res.ok, false);
  });
});

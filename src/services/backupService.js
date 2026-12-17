import { APP_EVENTS } from "../core/eventBus.js";
import {
  decryptBinaryBackupPayload,
  encodeBinaryBackup,
  parseBinaryBackupHeader,
  prepareImportedGiftRecords,
} from "../domain/backupCodec.js";
import { mergePrintOptions, stripLegacyLocalFonts } from "../domain/event.js";
import { formatTimestampForFilename, sanitizeFilename } from "../shared/date.js";
import { downloadBlob } from "../shared/download.js";

/**
 * 事项备份与恢复用例服务（JSON 明文导出 + EGLB .bin v1 加密导出/导入）
 */
export class BackupService {
  /**
   * @param {{
   *   store: import("../core/store.js").Store,
   *   bus: import("../core/eventBus.js").EventBus,
   *   giftRepo: import("../infra/giftRepo.js").GiftRepository,
   *   crypto: import("../infra/crypto.js").CryptoAdapter,
   *   authService: import("./authService.js").AuthService,
   *   eventService: import("./eventService.js").EventService,
   *   giftService: import("./giftService.js").GiftService,
   *   promptBackupPassword: () => Promise<string|null>,
   * }} deps
   */
  constructor({ store, bus, giftRepo, crypto, authService, eventService, giftService, promptBackupPassword }) {
    this.store = store;
    this.bus = bus;
    this.giftRepo = giftRepo;
    this.crypto = crypto;
    this.authService = authService;
    this.eventService = eventService;
    this.giftService = giftService;
    this.promptBackupPassword = promptBackupPassword;
  }

  _buildSafeEventSnapshot(event) {
    const compact = stripLegacyLocalFonts({ ...event });
    delete compact.passwordHash;
    return compact;
  }

  /**
   * 导出当前事项为明文 JSON 备份
   */
  async exportAsJson() {
    const event = this.store.get("currentEvent");
    const password = this.store.get("currentPassword");
    if (!event || !password) return { ok: false, error: "当前未打开事项。" };

    try {
      const rawGifts = await this.giftRepo.fetchByEvent(event.id);
      const decryptedGifts = rawGifts.map((gift) => {
        const decrypted = this.crypto.decrypt(gift.encryptedData, password);
        if (!decrypted) throw new Error("decrypt_failed");
        return {
          id: gift.id,
          eventId: event.id,
          guestLevelWeight: gift.guestLevelWeight ?? 0,
          levelUpdateTime: gift.levelUpdateTime ?? 0,
          ...decrypted,
        };
      });

      const payload = {
        version: 1,
        exportedAt: new Date().toISOString(),
        event: this._buildSafeEventSnapshot(event),
        gifts: decryptedGifts,
      };

      const filename = `${sanitizeFilename(event.name, "event")}_${formatTimestampForFilename()}.json`;
      downloadBlob(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }), filename);
      return { ok: true };
    } catch (error) {
      console.error("[BackupService] 导出 JSON 失败:", error);
      return { ok: false, error: "导出 JSON 文件失败，请重试。" };
    }
  }

  /**
   * 导出当前事项为 EGLB v1 二进制加密备份
   */
  async exportAsBinary() {
    const event = this.store.get("currentEvent");
    const password = this.store.get("currentPassword");
    if (!event || !password) return { ok: false, error: "当前未打开事项。" };

    try {
      const rawGifts = await this.giftRepo.fetchByEvent(event.id);
      const sanitizedGifts = rawGifts.map((gift) => {
        const decrypted = this.crypto.decrypt(gift.encryptedData, password);
        if (!decrypted) throw new Error("decrypt_failed");
        return {
          encryptedData: this.crypto.encrypt(decrypted, password),
          guestLevelWeight: gift.guestLevelWeight ?? 0,
          levelUpdateTime: gift.levelUpdateTime ?? 0,
        };
      });

      const payload = {
        version: 1,
        exportedAt: new Date().toISOString(),
        event: this._buildSafeEventSnapshot(event),
        gifts: sanitizedGifts,
      };

      const buffer = encodeBinaryBackup(payload, password, this.crypto);
      const filename = `${sanitizeFilename(event.name, "event")}_${formatTimestampForFilename()}.bin`;
      downloadBlob(new Blob([buffer], { type: "application/octet-stream" }), filename);
      return { ok: true };
    } catch (error) {
      console.error("[BackupService] 导出加密备份失败:", error);
      return { ok: false, error: "导出加密备份失败，请重试。" };
    }
  }

  /**
   * 从 EGLB .bin 文件导入并恢复（修复：跨密码导入时自动用当前事项密码重加密）
   * @param {File} file
   * @param {{ clearOldData?: boolean }} [options]
   */
  async importFromBinary(file, { clearOldData = false } = {}) {
    const event = this.store.get("currentEvent");
    if (!event || !file) {
      return { ok: false, error: "请先选择要导入的备份文件。" };
    }

    const currentPassword = await this.authService.verify({
      title: "导入验证",
      message: "请输入当前事项的管理密码以继续。",
      expectedHash: event.passwordHash,
      forceVerify: true,
    });
    if (currentPassword === null) return { ok: false, cancelled: true };

    try {
      const fileBytes = new Uint8Array(await file.arrayBuffer());
      const headerRes = parseBinaryBackupHeader(fileBytes);
      if (!headerRes.ok) return { ok: false, error: headerRes.error };

      let sourcePassword = currentPassword;
      let payload = decryptBinaryBackupPayload(headerRes.encryptedBase64, currentPassword, this.crypto);

      if (!payload) {
        const backupPassword = await this.promptBackupPassword();
        if (backupPassword === null) {
          return { ok: false, cancelled: true, info: "已取消导入。" };
        }
        payload = decryptBinaryBackupPayload(headerRes.encryptedBase64, backupPassword, this.crypto);
        if (!payload) {
          return { ok: false, error: "解密失败，密码错误或文件已损坏。" };
        }
        sourcePassword = backupPassword;
      }

      const rawGiftRecords = Array.isArray(payload.gifts) ? payload.gifts : [];
      // 先在内存中全部校验并重加密，确认无误后再写入/清空旧数据
      const prepared = prepareImportedGiftRecords(rawGiftRecords, sourcePassword, currentPassword, event.id, this.crypto);
      if (!prepared.ok) {
        return { ok: false, error: prepared.error };
      }

      await this.giftRepo.bulkInsertForEvent(event.id, prepared.records, Boolean(clearOldData));

      const eventSnapshot = payload.event && typeof payload.event === "object" ? payload.event : {};
      const updatedEvent = stripLegacyLocalFonts({
        ...event,
        ...eventSnapshot,
        id: event.id,
        passwordHash: event.passwordHash,
        printOptions: {
          ...mergePrintOptions(event.printOptions),
          ...(eventSnapshot.printOptions || {}),
        },
      });

      await this.eventService.persistCurrentEvent(updatedEvent);
      this.bus.emit(APP_EVENTS.EVENT_STYLE_CHANGED, { event: updatedEvent });
      await this.giftService.loadForCurrentEvent();

      return {
        ok: true,
        count: prepared.records.length,
        replaced: Boolean(clearOldData),
      };
    } catch (error) {
      console.error("[BackupService] 导入备份失败:", error);
      return { ok: false, error: "导入失败，文件格式可能无效或已损坏。" };
    }
  }
}

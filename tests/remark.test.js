import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PRESET_REMARK_FIELDS, REMARK_FIELDS } from "../src/config/remarkFields.js";
import { formatRemarkText, hasRemarkData, normalizeRemarkData } from "../src/domain/remark.js";
import { sanitizeRemarkFieldValue } from "../src/ui/remarkForm.js";

describe("remark 领域规则", () => {
  it("兼容旧版字符串备注并过滤空白", () => {
    assert.deepEqual(normalizeRemarkData("  老朋友  "), { custom: "老朋友" });
    assert.deepEqual(normalizeRemarkData("   "), {});
    assert.deepEqual(normalizeRemarkData(null), {});
    assert.deepEqual(normalizeRemarkData({ custom: "  ", gift: " 茅台 ", phone: "138" }), { gift: "茅台", phone: "138" });
  });

  it("备注存在性与格式化", () => {
    assert.equal(hasRemarkData({ remarkData: {} }), false);
    assert.equal(hasRemarkData({ remarkData: "有备注" }), true);
    assert.equal(formatRemarkText({ custom: "同事", gift: "礼盒", relation: "部门" }), "同事; 礼品：礼盒; 关系：部门");
    assert.equal(formatRemarkText({ gift: "礼盒" }, " / "), "礼品：礼盒");
  });

  it("礼品为多行文本域，custom 作为“其他”按钮排在预设末尾且不改变 REMARK_FIELDS 默认顺序", () => {
    assert.equal(REMARK_FIELDS[0].key, "custom");
    assert.equal(REMARK_FIELDS[0].label, "备注");
    assert.deepEqual(
      PRESET_REMARK_FIELDS.map((f) => f.key),
      ["gift", "relation", "phone", "address", "custom"]
    );
    const giftField = PRESET_REMARK_FIELDS.find((f) => f.key === "gift");
    const otherField = PRESET_REMARK_FIELDS[PRESET_REMARK_FIELDS.length - 1];
    assert.equal(giftField.multiline, true);
    assert.equal(otherField.buttonLabel, "其他");
    assert.equal(otherField.multiline, true);
    const phoneField = PRESET_REMARK_FIELDS.find((f) => f.key === "phone");
    assert.equal(phoneField.numericOnly, true);
  });

  it("电话备注字段仅保留数字，其他字段仅去除首尾空白", () => {
    assert.equal(sanitizeRemarkFieldValue("phone", "138-0013 8000abc"), "13800138000");
    assert.equal(sanitizeRemarkFieldValue("phone", "中文+86 139"), "86139");
    assert.equal(sanitizeRemarkFieldValue("phone", "00123"), "00123");
    assert.equal(sanitizeRemarkFieldValue("address", " 朝阳区 1 号 "), "朝阳区 1 号");
  });
});

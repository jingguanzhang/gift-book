import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatRemarkText, hasRemarkData, normalizeRemarkData } from "../src/domain/remark.js";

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
});

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  countAmountCorrections,
  countNameCorrections,
  diffRemarkChangeLog,
  formatNameChangeLog,
  getCorrectionQuota,
  getMaxEditableNameChars,
  isGiftModified,
  validateNameCorrection,
} from "../src/domain/audit.js";

describe("audit 纠错与日志规则", () => {
  it("统计姓名纠错次数兼容 changedFields 与旧版文案", () => {
    const history = [
      { type: "correction", changedFields: ["name"], changeLog: formatNameChangeLog("张三", "张四") },
      { type: "correction", changeLog: '将姓名由 "张四" 更正为 "张五"' },
      { type: "remark", changeLog: '备注从 （空） 修改为 "同事"' },
    ];
    assert.equal(countNameCorrections(history), 2);
    assert.equal(countNameCorrections([{ type: "correction", changeLog: "纠错姓名" }]), 1);
  });

  it("统计金额修改次数兼容 changedFields 与旧版文案", () => {
    assert.equal(countAmountCorrections([{ type: "correction", changedFields: ["amount"], changeLog: "调整" }]), 1);
    assert.equal(countAmountCorrections([{ type: "correction", changedFields: ["type"], changeLog: "将类型由 现金 修改为 微信" }]), 0);
    assert.equal(countAmountCorrections([{ type: "correction", changeLog: "将金额由 100 修改为 200" }]), 1);
  });

  it("姓名可改字数上限规则", () => {
    assert.equal(getMaxEditableNameChars(2, 0), 1);
    assert.equal(getMaxEditableNameChars(3, 0), 2);
    assert.equal(getMaxEditableNameChars(4, 0), 3);
    assert.equal(getMaxEditableNameChars(5, 0), 3);
    // 第二次无论长度只能改 1 个字
    assert.equal(getMaxEditableNameChars(4, 1), 1);
  });

  it("逐字纠错校验", () => {
    assert.equal(validateNameCorrection(["张", "三"], ["张", ""], 1).valid, false);
    assert.equal(validateNameCorrection(["张", "三"], ["张", "三"], 1).valid, false);
    assert.equal(validateNameCorrection(["张", "三"], ["李", "四"], 1).valid, false);
    assert.deepEqual(validateNameCorrection(["张", "三", "丰"], ["李", "四", "丰"], 2), {
      valid: true,
      newName: "李四丰",
    });
  });

  it("作废记录不允许再修改", () => {
    const quota = getCorrectionQuota({ abolished: true, history: [] });
    assert.equal(quota.canCorrectName, false);
    assert.equal(quota.canModifyAmount, false);
  });

  it("备注变更日志与修改标记", () => {
    const log = diffRemarkChangeLog({ custom: "旧", gift: "" }, { custom: "新", gift: "烟酒" });
    assert.equal(log, '备注从 "旧" 修改为 "新"；礼品从 （空） 修改为 "烟酒"');
    assert.equal(diffRemarkChangeLog({ gift: "茶" }, { gift: "茶" }), "");
    assert.equal(isGiftModified({ history: [{ type: "remark" }] }), false);
    assert.equal(isGiftModified({ history: [{ type: "correction" }] }), true);
  });
});

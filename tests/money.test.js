import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { addAmount, amountToChinese, formatCurrency, fromCents, toCents } from "../src/shared/money.js";

describe("money 工具", () => {
  it("元/分转换与累加无浮点误差", () => {
    assert.equal(toCents(0.1), 10);
    assert.equal(toCents(19.99), 1999);
    assert.equal(fromCents(30), 0.3);
    assert.equal(addAmount(0.1, 0.2), 0.3);
  });

  it("中文大写金额转换", () => {
    assert.equal(amountToChinese(0), "零元整");
    assert.equal(amountToChinese(1000), "壹仟元整");
    assert.equal(amountToChinese(10050), "壹万零伍拾元整");
    assert.equal(amountToChinese(123.45), "壹佰贰拾叁元肆角伍分");
    assert.equal(amountToChinese(123.4), "壹佰贰拾叁元肆角整");
    assert.equal(amountToChinese(100.05), "壹佰元零伍分");
    assert.equal(amountToChinese(0.5), "伍角整");
    assert.equal(amountToChinese(0.05), "零伍分");
    assert.equal(amountToChinese(""), "");
    assert.equal(amountToChinese(NaN), "");
  });

  it("人民币格式化", () => {
    assert.match(formatCurrency(1234.5), /1,234\.50/);
    assert.match(formatCurrency(null), /0\.00/);
  });
});

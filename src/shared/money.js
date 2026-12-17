const rmbFormatter = new Intl.NumberFormat("zh-CN", {
  style: "currency",
  currency: "CNY",
});

/**
 * 格式化金额为人民币字符串，如 "¥1,234.56"
 * @param {number} amount
 * @returns {string}
 */
export function formatCurrency(amount) {
  const num = Number(amount);
  return rmbFormatter.format(Number.isFinite(num) ? num : 0);
}

/**
 * 将金额（元）安全转换为整数“分”，避免浮点累加误差
 * @param {number} amount
 * @returns {number}
 */
export function toCents(amount) {
  const num = Number(amount);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100);
}

/**
 * 将整数“分”还原为“元”
 * @param {number} cents
 * @returns {number}
 */
export function fromCents(cents) {
  return Math.round(Number(cents) || 0) / 100;
}

/**
 * 精确加法/更新差额
 * @param {number} base
 * @param {number} delta
 * @returns {number}
 */
export function addAmount(base, delta) {
  return fromCents(toCents(base) + toCents(delta));
}

/**
 * 将数字金额转换为中文大写金额
 * @param {number|string} n
 * @returns {string}
 */
export function amountToChinese(n) {
  if (typeof n !== "number" && typeof n !== "string") return "";
  const num = parseFloat(n);
  if (Number.isNaN(num)) return "";
  if (num === 0) return "零元整";

  let unit = "京亿万仟佰拾兆万仟佰拾亿仟佰拾万仟佰拾元角分";
  let str = "";
  const isNegative = num < 0;
  const absNum = Math.abs(num);
  let s = absNum.toString();

  if (s.includes(".") || s.includes("e") || s.includes("E")) {
    s = Math.round(absNum * 100).toString();
    if (s.length === 1) s = "00" + s;
    else if (s.length === 2) s = "0" + s;
  } else {
    s += "00";
  }

  if (s.length > unit.length) return "金额过大";
  unit = unit.slice(unit.length - s.length);

  for (let i = 0; i < s.length; i++) {
    str += "零壹贰叁肆伍陆柒捌玖".charAt(Number(s.charAt(i))) + unit.charAt(i);
  }

  const result = str
    .replace(/零(仟|佰|拾|角)/g, "零")
    .replace(/(零)+/g, "零")
    .replace(/零(兆|万|亿|元)/g, "$1")
    .replace(/(兆|亿)万/g, "$1")
    .replace(/(京|兆)亿/g, "$1")
    .replace(/(京)兆/g, "$1")
    .replace(/(亿)万/g, "$1")
    .replace(/(京|兆|亿|仟|佰|拾)(万?)(.)/g, "$1$2$3")
    .replace(/零元/g, "元")
    .replace(/零分/g, "")
    .replace(/零角/g, "零")
    .replace(/元$/g, "元整")
    .replace(/角$/g, "角整")
    .replace(/^元整$/, "零元整")
    .replace(/^元/, "");

  return isNegative ? `负${result}` : result;
}

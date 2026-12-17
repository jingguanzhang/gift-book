/**
 * 收款渠道配置（新增渠道时仅需在此追加）
 */
export const PAYMENT_TYPES = Object.freeze([
  { id: "cash", value: "现金", label: "现金", default: true, requiresCustomRemark: false },
  { id: "wechat", value: "微信", label: "微信", default: false, requiresCustomRemark: false },
  { id: "alipay", value: "支付宝", label: "支付宝", default: false, requiresCustomRemark: false },
  { id: "other", value: "其他", label: "其他", default: false, requiresCustomRemark: true },
]);

export const DEFAULT_PAYMENT_TYPE = PAYMENT_TYPES.find((p) => p.default)?.value || PAYMENT_TYPES[0].value;

const PAYMENT_TYPE_MAP = new Map(PAYMENT_TYPES.map((p) => [p.value, p]));

/**
 * @param {string} value
 */
export function getPaymentType(value) {
  return PAYMENT_TYPE_MAP.get(value) || null;
}

/**
 * 结构化备注字段配置（新增字段时仅需在此追加）
 */
export const REMARK_FIELDS = Object.freeze([
  { key: "custom", label: "备注", multiline: true, excelWidth: 30, preset: false },
  { key: "gift", label: "礼品", multiline: false, excelWidth: 20, preset: true },
  { key: "relation", label: "关系", multiline: false, excelWidth: 15, preset: true },
  { key: "phone", label: "电话", multiline: false, excelWidth: 18, preset: true },
  { key: "address", label: "住址", multiline: false, excelWidth: 25, preset: true },
]);

export const PRESET_REMARK_FIELDS = Object.freeze(REMARK_FIELDS.filter((f) => f.preset));

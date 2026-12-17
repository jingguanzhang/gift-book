/**
 * 结构化备注字段配置（新增字段时仅需在此追加）
 */
export const REMARK_FIELDS = Object.freeze([
  { key: "custom", label: "备注", buttonLabel: "其他", multiline: true, excelWidth: 30, preset: true, presetOrder: 99 },
  { key: "gift", label: "礼品", multiline: true, excelWidth: 20, preset: true, presetOrder: 1 },
  { key: "relation", label: "关系", multiline: false, excelWidth: 15, preset: true, presetOrder: 2 },
  { key: "phone", label: "电话", multiline: false, numericOnly: true, excelWidth: 18, preset: true, presetOrder: 3 },
  { key: "address", label: "住址", multiline: false, excelWidth: 25, preset: true, presetOrder: 4 },
]);

export const PRESET_REMARK_FIELDS = Object.freeze(
  REMARK_FIELDS.filter((f) => f.preset).sort((a, b) => (a.presetOrder ?? 0) - (b.presetOrder ?? 0))
);

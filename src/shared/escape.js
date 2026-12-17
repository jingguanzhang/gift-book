const ESCAPE_MAP = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

/**
 * HTML 实体转义，防止 XSS
 * @param {unknown} value
 * @returns {string}
 */
export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ESCAPE_MAP[ch]);
}

const ALLOWED_TAGS = new Set(["B", "STRONG", "I", "EM", "U", "BR", "DIV", "P", "SPAN", "FONT"]);
const SAFE_COLOR_RE = /^(#[0-9a-fA-F]{3,6}|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)|[a-zA-Z]{3,20})$/;
const SAFE_FONT_SIZE_RE = /^[1-7]$/;
const SAFE_STYLE_PROPS = new Set(["color", "font-weight", "font-style", "text-decoration", "font-size", "text-align"]);

/**
 * 对副屏富文本编辑器（Pell）的 HTML 做白名单清洗
 * 仅保留基础格式标签与安全属性，剔除脚本、事件处理器与危险样式
 * @param {string} html
 * @returns {string}
 */
export function sanitizeRichText(html) {
  if (!html || typeof html !== "string") return "";
  if (typeof DOMParser === "undefined") {
    return escapeHtml(html);
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(html, "text/html");

  const cleanNode = (node) => {
    const children = Array.from(node.childNodes);
    for (const child of children) {
      if (child.nodeType === 3) continue; // Text
      if (child.nodeType !== 1) {
        child.remove();
        continue;
      }

      const tag = child.tagName.toUpperCase();
      if (tag === "SCRIPT" || tag === "STYLE" || tag === "IFRAME" || tag === "OBJECT") {
        child.remove();
        continue;
      }

      if (!ALLOWED_TAGS.has(tag)) {
        cleanNode(child);
        child.replaceWith(...Array.from(child.childNodes));
        continue;
      }

      for (const attr of Array.from(child.attributes)) {
        const name = attr.name.toLowerCase();
        const val = attr.value.trim();
        if (name === "color" && tag === "FONT" && SAFE_COLOR_RE.test(val)) continue;
        if (name === "size" && tag === "FONT" && SAFE_FONT_SIZE_RE.test(val)) continue;
        if (name === "style") {
          const safeDecls = val
            .split(";")
            .map((d) => d.trim())
            .filter(Boolean)
            .filter((decl) => {
              const colonIdx = decl.indexOf(":");
              if (colonIdx === -1) return false;
              const prop = decl.slice(0, colonIdx).trim().toLowerCase();
              const propVal = decl.slice(colonIdx + 1).trim();
              if (!SAFE_STYLE_PROPS.has(prop)) return false;
              if (/expression|url\s*\(|javascript:/i.test(propVal)) return false;
              return true;
            });
          if (safeDecls.length > 0) {
            child.setAttribute("style", safeDecls.join("; "));
          } else {
            child.removeAttribute("style");
          }
          continue;
        }
        child.removeAttribute(attr.name);
      }

      cleanNode(child);
    }
  };

  cleanNode(doc.body);
  return doc.body.innerHTML;
}

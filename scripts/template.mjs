const ENTITIES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const escapeHtml = (v) => v == null || typeof v === "object" ? "" : String(v).replace(/[&<>"']/g, (c) => ENTITIES[c]);

export function present(v) {
  if (v == null || v === false || v === "") return false;
  if (Array.isArray(v)) return v.length > 0;
  if (typeof v === "object") return Object.keys(v).length > 0;
  return true;
}

function lookup(ctx, key) {
  let cur = ctx;
  for (const part of key.split(".")) {
    if (cur == null || ["__proto__", "constructor", "prototype"].includes(part)) return undefined;
    cur = cur[part];
  }
  return cur;
}

export function render(source, context) {
  const re = /\{\{\{\s*([\w.]+)\s*\}\}\}|\{\{(.*?)\}\}/gs;
  let pos = 0;
  const root = [];
  const stack = [{ type: "root", nodes: root }];
  const current = () => stack[stack.length - 1];

  for (const m of source.matchAll(re)) {
    let before = source.slice(pos, m.index);
    let after = m.index + m[0].length;
    const expr = m[1] ? "" : m[2].trim();
    const control = !m[1] && /^[#/]|^else$/.test(expr);

    // Remove indentation around control tags that occupy their own line.
    if (control) {
      const lineStart = before.match(/(^|\n)[ \t]*$/);
      const lineEnd = source.slice(after).match(/^[ \t]*\n/);
      if (lineStart && lineEnd) {
        before = before.slice(0, before.length - lineStart[0].length + lineStart[1].length);
        after += lineEnd[0].length;
      }
    }
    if (before) current().nodes.push({ type: "text", value: before });
    pos = after;

    if (m[1]) {
      current().nodes.push({ type: "raw", key: m[1] });
    } else if (control) {
      if (expr === "else") {
        const node = current();
        if (!node.alt) throw new Error("Unexpected {{else}} in template");
        node.nodes = node.alt;
      } else if (expr.startsWith("/")) {
        const node = stack.pop();
        if (node.type !== expr.slice(1).trim()) throw new Error("Mismatched template tag: " + expr);
      } else {
        const match = expr.match(/^#(if|unless|each)\s+([\w.]+)(?:\s+as\s+(\w+))?$/);
        if (!match) throw new Error("Invalid template tag: " + expr);
        const node = { type: match[1], key: match[2], alias: match[3] || "item", body: [], alt: [] };
        node.nodes = node.body;
        current().nodes.push(node);
        stack.push(node);
      }
    } else {
      current().nodes.push({ type: "value", key: expr });
    }
  }
  // When a control tag consumes the following newline, the regex cursor still continues at the tag end.
  // Adjust by accounting for skipped characters below.
  if (stack.length !== 1) throw new Error("Unclosed template block: " + current().type);
  if (pos < source.length) root.push({ type: "text", value: source.slice(pos) });

  const walk = (nodes, ctx) => nodes.map((n) => {
    switch (n.type) {
      case "text": return n.value;
      case "value": {
        const v = lookup(ctx, n.key);
        if (v === undefined) throw new Error("Undefined template value: " + n.key);
        return escapeHtml(v);
      }
      case "raw": {
        const v = lookup(ctx, n.key);
        if (v === undefined) throw new Error("Undefined template value: " + n.key);
        return typeof v === "object" && v !== null ? "" : (v ?? "");
      }
      case "if": return walk(present(lookup(ctx, n.key)) ? n.body : n.alt, ctx);
      case "unless": return walk(!present(lookup(ctx, n.key)) ? n.body : n.alt, ctx);
      case "each": {
        const arr = lookup(ctx, n.key);
        if (!Array.isArray(arr)) return "";
        return arr.map((item, i) => {
          const meta = { index: i, first: i === 0, last: i === arr.length - 1, number: String(i + 1).padStart(2, "0") };
          const scoped = item !== null && typeof item === "object"
            ? Object.assign(Object.create(null), item, { loop: meta })
            : Object.assign(Object.create(null), { value: item, loop: meta });
          return walk(n.body, Object.assign(Object.create(null), ctx, { [n.alias]: scoped }));
        }).join("");
      }
    }
  }).join("");
  return walk(root, context);
}

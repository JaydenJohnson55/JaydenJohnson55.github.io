// Splits the tutor's plain text into words, **bold**, `code` and code blocks.
// Powers written as 2**3 or x**2 are left exactly as they are.
const PARTS = /```(?:[\w+#-]*\n)?([\s\S]*?)(?:```|$)|`([^`\n]+)`|(?<![\w)\]*])\*\*(?=\S)([^*\n]+?)(?<=\S)\*\*(?![\w(*])/g;

export function splitText(text) {
  const out = [];
  let from = 0;
  for (const m of text.matchAll(PARTS)) {
    if (m.index > from) out.push({ kind: 'words', text: text.slice(from, m.index) });
    out.push(m[1] !== undefined ? { kind: 'block', text: m[1] } : m[2] !== undefined ? { kind: 'code', text: m[2] } : { kind: 'bold', text: m[3] });
    from = m.index + m[0].length;
  }
  if (from < text.length) out.push({ kind: 'words', text: text.slice(from) });
  return out;
}

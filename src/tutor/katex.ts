import katex from "katex";
import "katex/dist/katex.min.css";

export function renderLatexHtml(tex: string, displayMode = true): string {
  try {
    return katex.renderToString(tex, {
      displayMode,
      throwOnError: false,
      strict: "ignore",
    });
  } catch {
    return `<code>${escapeHtml(tex)}</code>`;
  }
}

export function renderMixedHtml(text: string): string {
  const parts: string[] = [];
  const re = /\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text))) {
    parts.push(escapeHtml(text.slice(last, match.index)).replace(/\n/g, "<br/>"));
    const display = Boolean(match[1]);
    parts.push(renderLatexHtml((match[1] ?? match[2] ?? "").trim(), display));
    last = match.index + match[0].length;
  }
  parts.push(escapeHtml(text.slice(last)).replace(/\n/g, "<br/>"));
  return parts.join("");
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

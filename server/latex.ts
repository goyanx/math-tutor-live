import katex from "katex";

export type RenderResult = {
  ok: boolean;
  html: string;
  error?: string;
};

export function renderLatex(tex: string, displayMode = true): RenderResult {
  const source = tex.trim();
  if (!source) return { ok: true, html: "" };
  try {
    const html = katex.renderToString(source, {
      displayMode,
      throwOnError: true,
      strict: "ignore",
      trust: false,
      output: "html",
    });
    return { ok: true, html };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      html: `<code class="latex-error">${escapeHtml(source)}</code>`,
      error: message,
    };
  }
}

export function renderMixedMarkdown(text: string): string {
  // Split on $$...$$ and $...$ while leaving the rest as escaped text with light markdown.
  const parts: string[] = [];
  const re = /\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text))) {
    parts.push(renderPlain(text.slice(last, match.index)));
    const display = Boolean(match[1]);
    const tex = (match[1] ?? match[2] ?? "").trim();
    const rendered = renderLatex(tex, display);
    parts.push(rendered.html);
    last = match.index + match[0].length;
  }
  parts.push(renderPlain(text.slice(last)));
  return parts.join("");
}

function renderPlain(text: string): string {
  const escaped = escapeHtml(text);
  return escaped
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\n/g, "<br/>");
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function extractLatexBlocks(text: string): string[] {
  const blocks: string[] = [];
  const re = /\$\$([\s\S]+?)\$\$/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text))) {
    blocks.push(match[1].trim());
  }
  return blocks;
}

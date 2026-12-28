import type { AppConfig } from "./config.ts";

export async function mathpixToLatex(
  config: AppConfig,
  imageDataUrl: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ latex: string; mocked: boolean } | null> {
  if (!config.mathpixAppId || !config.mathpixAppKey) return null;
  const response = await fetchImpl("https://api.mathpix.com/v3/text", {
    method: "POST",
    headers: {
      app_id: config.mathpixAppId,
      app_key: config.mathpixAppKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      src: imageDataUrl,
      formats: ["latex_styled", "text"],
      data_options: { include_latex: true },
    }),
  });
  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Mathpix error ${response.status}: ${errText.slice(0, 300)}`);
  }
  const data = (await response.json()) as { latex_styled?: string; text?: string };
  return { latex: data.latex_styled || data.text || "", mocked: false };
}

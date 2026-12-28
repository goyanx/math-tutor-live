export type UiMode = "voice" | "classic";

export const MODE_KEY = "math-tutor-live-ui-mode";

export function parseUiMode(value: string | null | undefined): UiMode {
  return value === "classic" ? "classic" : "voice";
}

export function readUiMode(storage: Pick<Storage, "getItem"> | null | undefined): UiMode {
  try {
    return parseUiMode(storage?.getItem(MODE_KEY));
  } catch {
    return "voice";
  }
}

export function writeUiMode(storage: Pick<Storage, "setItem"> | null | undefined, mode: UiMode): void {
  try {
    storage?.setItem(MODE_KEY, mode);
  } catch {
    // Private browsing can block localStorage; the in-memory choice still applies.
  }
}

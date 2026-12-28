export type OrbCorner = "br" | "bl" | "tr" | "tl";

export const ORB_CORNER_KEY = "math-tutor-live-orb-corner";
export const ORB_SIZE = 64;

export function parseOrbCorner(value: string | null | undefined): OrbCorner {
  return value === "bl" || value === "tr" || value === "tl" ? value : "br";
}

export function readOrbCorner(storage: Pick<Storage, "getItem"> | null | undefined): OrbCorner {
  try {
    return parseOrbCorner(storage?.getItem(ORB_CORNER_KEY));
  } catch {
    return "br";
  }
}

export function writeOrbCorner(storage: Pick<Storage, "setItem"> | null | undefined, corner: OrbCorner): void {
  try {
    storage?.setItem(ORB_CORNER_KEY, corner);
  } catch {
    /* ignore */
  }
}

export function snapCorner(x: number, y: number, width: number, height: number): OrbCorner {
  const right = x > width / 2;
  const bottom = y > height / 2;
  if (bottom && right) return "br";
  if (bottom && !right) return "bl";
  if (!bottom && right) return "tr";
  return "tl";
}

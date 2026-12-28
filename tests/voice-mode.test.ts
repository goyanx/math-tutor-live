import { describe, expect, it } from "vitest";
import { parseUiMode, readUiMode, writeUiMode, MODE_KEY } from "../src/tutor/mode.ts";
import { mapVoiceCommand, spokenAnswerFromUtterance } from "../src/voice/commands.ts";
import { parseOrbCorner, readOrbCorner, snapCorner, writeOrbCorner, ORB_CORNER_KEY } from "../src/voice/orbDock.ts";
import { executeTool, LIVE_TOOLS } from "../server/tools.ts";
import { testConfig } from "./helpers.ts";

function memoryStorage(initial: Record<string, string> = {}) {
  const data = { ...initial };
  return {
    getItem(key: string) {
      return data[key] ?? null;
    },
    setItem(key: string, value: string) {
      data[key] = value;
    },
    data,
  };
}

describe("UI mode switching", () => {
  it("defaults to voice mode", () => {
    expect(parseUiMode(null)).toBe("voice");
    expect(readUiMode(memoryStorage())).toBe("voice");
  });

  it("persists classic mode", () => {
    const storage = memoryStorage();
    writeUiMode(storage, "classic");
    expect(storage.data[MODE_KEY]).toBe("classic");
    expect(readUiMode(storage)).toBe("classic");
    writeUiMode(storage, "voice");
    expect(readUiMode(storage)).toBe("voice");
  });
});

describe("voice-command mapping", () => {
  it("maps spoken tutor requests to tools", () => {
    expect(mapVoiceCommand("please check my work")?.name).toBe("check_work");
    expect(mapVoiceCommand("next step")?.name).toBe("derive_step");
    expect(mapVoiceCommand("show the full solution")?.args.mode).toBe("full");
    expect(mapVoiceCommand("new page")?.name).toBe("switch_page");
    expect(mapVoiceCommand("close the plot")?.name).toBe("close_plot");
    expect(mapVoiceCommand("k L equals n pi")).toBeNull();
  });

  it("treats a non-command utterance as a spoken blank answer", () => {
    expect(spokenAnswerFromUtterance("k L = n pi", true)).toBe("k L = n pi");
    expect(spokenAnswerFromUtterance("check my work", true)).toBeNull();
    expect(spokenAnswerFromUtterance("k L = n pi", false)).toBeNull();
  });

  it("declares close_plot and accepts a spoken answer from the transcript", async () => {
    expect(LIVE_TOOLS.map((t) => t.name)).toContain("close_plot");
    const config = await testConfig();
    const closed = await executeTool(config, "close_plot", {});
    expect(closed.ui.action).toBe("close_plot");
    const checked = await executeTool(
      config,
      "evaluate_answer",
      { expected: "n pi" },
      { transcript: "user: n pi" },
    );
    expect(checked.correct).toBe(true);
  });
});

describe("orb corner dock", () => {
  it("defaults to the bottom-right and snaps to the nearest corner", () => {
    expect(parseOrbCorner(null)).toBe("br");
    expect(snapCorner(1200, 700, 1280, 800)).toBe("br");
    expect(snapCorner(40, 700, 1280, 800)).toBe("bl");
    expect(snapCorner(1200, 40, 1280, 800)).toBe("tr");
    expect(snapCorner(40, 40, 1280, 800)).toBe("tl");
  });

  it("persists the chosen corner", () => {
    const storage = memoryStorage();
    writeOrbCorner(storage, "tl");
    expect(storage.data[ORB_CORNER_KEY]).toBe("tl");
    expect(readOrbCorner(storage)).toBe("tl");
  });
});

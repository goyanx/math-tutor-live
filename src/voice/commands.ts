export type VoiceCommand = {
  name: string;
  args: Record<string, unknown>;
};

const RULES: Array<{ test: RegExp; command: VoiceCommand }> = [
  { test: /\b(check my work|check this|is this right|did i mess up)\b/i, command: { name: "check_work", args: {} } },
  { test: /\b(next step|what.?s next|continue)\b/i, command: { name: "derive_step", args: { mode: "next_step" } } },
  { test: /\b(full solution|show the solution|show me the answer)\b/i, command: { name: "derive_step", args: { mode: "full" } } },
  { test: /\b(hint|i.?m stuck|help me)\b/i, command: { name: "give_hint", args: {} } },
  { test: /\b(new page|blank page)\b/i, command: { name: "switch_page", args: { action: "new" } } },
  { test: /\b(next page)\b/i, command: { name: "switch_page", args: { action: "next" } } },
  { test: /\b(previous page|prev page|last page)\b/i, command: { name: "switch_page", args: { action: "prev" } } },
  { test: /\b(clear marks|clear the marks|erase the highlights)\b/i, command: { name: "clear_highlights", args: {} } },
  { test: /\b(close the plot|hide the plot|close plot)\b/i, command: { name: "close_plot", args: {} } },
  { test: /\b(show (the )?plot|plot (it|this)|graph (it|this))\b/i, command: { name: "show_plot", args: { preset: "particle_in_box" } } },
  { test: /\b(open (the )?textbook|show (the )?book)\b/i, command: { name: "open_textbook", args: {} } },
  { test: /\b(practice problem|new problem)\b/i, command: { name: "new_practice_problem", args: {} } },
];

export function mapVoiceCommand(utterance: string): VoiceCommand | null {
  const text = utterance.trim();
  if (!text) return null;
  for (const rule of RULES) {
    if (rule.test.test(text)) return rule.command;
  }
  return null;
}

export function spokenAnswerFromUtterance(utterance: string, fillInActive: boolean): string | null {
  if (!fillInActive) return null;
  const text = utterance.trim();
  if (!text || mapVoiceCommand(text)) return null;
  return text;
}

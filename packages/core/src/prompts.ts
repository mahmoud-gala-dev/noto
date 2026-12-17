export interface PromptNote {
  noteId: string;
  title: string;
  text: string;
}

/** The variables a prompt holds, in the order they first appear, once each. */
export function promptVariables(text: string): string[] {
  const seen: string[] = [];
  for (const match of text.matchAll(/\{\{\s*([^{}\s][^{}]*?)\s*\}\}/g)) {
    const name = (match[1] ?? '').trim();
    if (name.length > 0 && !seen.includes(name)) seen.push(name);
  }
  return seen;
}

/**
 * The prompt with its variables filled in. A variable left empty stays as it
 * was written, so a half-filled prompt still says what is missing.
 */
export function fillPrompt(text: string, values: Record<string, string>): string {
  return text.replace(/\{\{\s*([^{}\s][^{}]*?)\s*\}\}/g, (whole, name: string) => {
    const value = values[name.trim()];
    return value !== undefined && value.trim().length > 0 ? value : whole;
  });
}

/** The prompts a query keeps: its title or its text, either one is enough. */
export function filterPrompts(prompts: readonly PromptNote[], query: string): PromptNote[] {
  const needle = query.trim().toLowerCase();
  if (needle.length === 0) return [...prompts];
  return prompts.filter(
    (prompt) => prompt.title.toLowerCase().includes(needle) || prompt.text.toLowerCase().includes(needle),
  );
}

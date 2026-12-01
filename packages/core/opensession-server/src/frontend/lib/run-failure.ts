// Bun appends this hint to every failed fetch's message. It is advice for
// whoever wrote the fetch call, so a run failure shown to a person drops it.
const BUN_FETCH_HINT =
  /\s*For more information, pass `verbose: true` in the second argument to fetch\(\)\.?/g;

/** A run failure's message as the conversation shows it. */
export function runFailureText(message: string): string {
  return message.replace(BUN_FETCH_HINT, "").trim();
}

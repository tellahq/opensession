/**
 * The text a Slack-started session is titled from.
 *
 * A mention inside a thread opens with "<name> asked in a Slack thread:" and
 * the thread history, with the person's own request last. Titling from that
 * prompt named every such session after its intro line, and the summary model
 * saw the thread before the request, so it named the thread ("Respond to
 * Slack thread") instead of the work. Lead with the request: the provisional
 * first-line title is then the request itself, and the summary model reads
 * it before the thread that explains it.
 */
export function slackTitleSource(prompt: string, request?: string): string {
  const ask = request?.trim();
  if (!ask) return prompt;
  if (prompt.trim().startsWith(ask)) return prompt;
  return `${ask}\n\nThe Slack thread it was asked in:\n${prompt}`;
}

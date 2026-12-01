import { useAgentName } from "../hooks/useAgentName";

/** Plain text for compact session references, using the same reactive identity. */
export function AgentName({ sessionId }: { sessionId: string }) {
  return useAgentName(sessionId);
}

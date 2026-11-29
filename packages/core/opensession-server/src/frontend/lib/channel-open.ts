// Starting a direct or group message from anywhere in Channels.

import { openConversation } from "./api/slack-channels";
import { errorMessage } from "./error-message";
import { refreshConversations } from "./slack-conversations";
import { toast } from "../ui/toast";

/** The conversation with `users` (opened if new), or undefined after
 *  telling the person why not. */
export async function startConversation(
  users: readonly string[],
): Promise<string | undefined> {
  const id = await openConversation(users)
    .then((res) => res.id)
    .catch((e) => {
      toast(errorMessage(e, "Couldn't start the conversation"), {
        variant: "error",
      });
      return undefined;
    });
  if (id) void refreshConversations();
  return id;
}

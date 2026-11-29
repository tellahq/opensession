// Joining or leaving a channel from anywhere in Channels: one request, then
// the sidebar asks again so the channel appears or goes.

import { setMembership } from "./api/slack-channels";
import { errorMessage } from "./error-message";
import { refreshConversations } from "./slack-conversations";
import { toast } from "../ui/toast";

/** Join (or leave) `id`, named `label` in the toast. True once Slack agrees. */
export async function changeMembership(
  id: string,
  label: string,
  join: boolean,
): Promise<boolean> {
  const ok = await setMembership(id, join)
    .then((res) => res.ok)
    .catch((e) => {
      toast(
        errorMessage(
          e,
          join ? "Couldn't join the channel" : "Couldn't leave the channel",
        ),
        { variant: "error" },
      );
      return false;
    });
  if (!ok) return false;
  void refreshConversations();
  toast(join ? `Joined ${label}` : `Left ${label}`);
  return true;
}

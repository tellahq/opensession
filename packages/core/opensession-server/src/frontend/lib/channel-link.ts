// A whole conversation's Slack link: copied, or opened in Slack, from the
// conversation's header menu and its sidebar row, as in Slack.
import { fetchConversationLink } from "./api/slack-channels";
import { errorMessage } from "./error-message";
import { copyToClipboard } from "./share-link";
import { toast } from "../ui/toast";

function withLink(id: string, use: (url: string) => void): void {
  void fetchConversationLink(id)
    .then(({ url }) => use(url))
    .catch((e) =>
      toast(errorMessage(e, "Couldn't get the conversation link"), {
        variant: "error",
      }),
    );
}

export function copyConversationLink(id: string): void {
  withLink(id, (url) => copyToClipboard(url, () => toast("Link copied")));
}

export function openConversationInSlack(id: string): void {
  withLink(id, (url) => window.open(url, "_blank", "noopener"));
}

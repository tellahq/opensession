import { describe, expect, test } from "bun:test";
import { actionItems, withoutActionItems } from "./meeting-notes";
import { readHuddleCanvas } from "./slack-huddle-canvas";

const mention = (ref: string) =>
  ({ "@U1": "@Ada", "@U2": "@Grace", "#C9": "#launches" })[ref] ?? ref;

// The shape Slack's huddle canvas downloads as, with made-up content.
const CANVAS = `<div class="quip-canvas-content"><h1 id="a"><control id="b"><img src="x" alt="headphones">:headphones:</img></control> Huddle AI notes &amp; transcript: 12/1/26 in <control id="c"><a>#C9</a></control></h1><p id="d" class="line">AI took notes for this huddle from <b>5:00:49 PM - 5:30:00 PM GMT+1</b>. <control id="e"><a>@U1</a></control> and <control id="f"><a>@U2</a></control> discussed the checkout launch &amp; pricing. <lnk href="https://example.test/p1">View huddle in channel</lnk></p><h2 id="g"><control><img alt="handshake">:handshake:</img></control> Attendees</h2><p class="line"><control><a>@U1</a></control> and <control><a>@U2</a></control></p><h2><control><img alt="star">:star:</img></control> Summary</h2><ul><li><span>Checkout launch timing</span></li><ul><li><control><a>@U1</a></control> wants to ship <b>Friday</b> [0:53]</li><li>Flag first, 10% of traffic [2:10]</li></ul><li>Pricing page</li></ul><hr/><h2><control><img alt="white_check_mark">:white_check_mark:</img></control> Action items</h2><ul><li><control><a>@U2</a></control> write the rollback runbook [19:46]</li><li>Post the plan in <control><a>#C9</a></control></li></ul></div>`;

describe("readHuddleCanvas", () => {
  const read = readHuddleCanvas(CANVAS, mention);

  test("the gist is what was discussed, without Slack's boilerplate", () => {
    expect(read.gist).toBe(
      "@Ada and @Grace discussed the checkout launch & pricing.",
    );
  });

  test("attendees are the ids in the Attendees section", () => {
    expect(read.attendees).toEqual(["U1", "U2"]);
  });

  test("the first summary topic becomes the title", () => {
    expect(read.topic).toBe("Checkout launch timing");
  });

  test("the summary keeps the sections and their nesting", () => {
    expect(read.summary).toBe(
      [
        "@Ada and @Grace discussed the checkout launch & pricing.",
        "",
        "**Summary**",
        "- Checkout launch timing",
        "  - @Ada wants to ship **Friday** [0:53]",
        "  - Flag first, 10% of traffic [2:10]",
        "- Pricing page",
        "",
        "**Action items**",
        "- @Grace write the rollback runbook [19:46]",
        "- Post the plan in #launches",
      ].join("\n"),
    );
  });

  test("its action items read like any other note's", () => {
    expect(actionItems(read.summary)).toEqual([
      "@Grace write the rollback runbook [19:46]",
      "Post the plan in #launches",
    ]);
    expect(withoutActionItems(read.summary)).not.toContain("runbook");
  });

  test("odd markup comes through as text", () => {
    expect(readHuddleCanvas("<p>Just a line</p>", mention)).toEqual({
      summary: "Just a line",
      gist: "Just a line",
      topic: null,
      attendees: [],
    });
  });
});

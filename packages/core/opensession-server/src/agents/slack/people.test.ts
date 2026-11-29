import { expect, test } from "bun:test";
import { personFromSlack } from "./people";

const emoji = (name: string) => (name === "palm_tree" ? "🌴" : undefined);

test("a profile card reads name, title, time zone and a live status", () => {
  const person = personFromSlack(
    {
      id: "U1",
      name: "ada",
      tz: "Europe/London",
      tz_offset: 0,
      profile: {
        real_name: "Ada Lovelace",
        display_name: "ada",
        title: "Engineer",
        image_192: "https://example.test/ada.png",
        status_text: "On leave",
        status_emoji: ":palm_tree:",
        status_expiration: 0,
      },
    },
    emoji,
  );
  expect(person).toEqual({
    id: "U1",
    name: "Ada Lovelace",
    displayName: "ada",
    title: "Engineer",
    avatarUrl: "https://example.test/ada.png",
    tz: "Europe/London",
    tzOffset: 0,
    statusText: "On leave",
    statusEmoji: "🌴",
    isBot: false,
    deleted: false,
  });
});

test("an expired status is left out", () => {
  const person = personFromSlack(
    {
      id: "U2",
      profile: {
        real_name: "Grace",
        status_text: "Lunch",
        status_emoji: ":palm_tree:",
        status_expiration: 1000,
      },
    },
    emoji,
  );
  expect(person.statusText).toBeUndefined();
  expect(person.statusEmoji).toBeUndefined();
});

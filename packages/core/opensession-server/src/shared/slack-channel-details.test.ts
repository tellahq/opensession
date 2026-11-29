import { expect, test } from "bun:test";
import {
  ChannelTextBody,
  filterMembers,
  sortMembers,
} from "./slack-channel-details";

const members = [
  { id: "U3", name: "Grace" },
  { id: "U1", name: "Ada" },
  { id: "U2", name: "Zed" },
];

test("members sort by name with you first", () => {
  expect(sortMembers(members, "U2").map((m) => m.name)).toEqual([
    "Zed",
    "Ada",
    "Grace",
  ]);
});

test("the member filter matches part of a name", () => {
  expect(filterMembers(members, "@gr").map((m) => m.id)).toEqual(["U3"]);
  expect(filterMembers(members, " ")).toHaveLength(3);
});

test("a topic is at most 250 characters", () => {
  expect(
    ChannelTextBody.safeParse({ field: "topic", value: "x".repeat(251) })
      .success,
  ).toBe(false);
  expect(
    ChannelTextBody.safeParse({ field: "purpose", value: "" }).success,
  ).toBe(true);
});

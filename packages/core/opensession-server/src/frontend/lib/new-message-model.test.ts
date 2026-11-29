import { expect, test } from "bun:test";
import { pickCandidates } from "./new-message-model";

const people = [
  { id: "U1", name: "ada", realName: "Ada Lovelace" },
  { id: "U2", name: "grace", realName: "Grace Hopper" },
  { id: "U3", name: "alan", realName: "Alan Turing" },
  { id: "U4", name: "sam", realName: "Sam Adams" },
];

test("names that start with the query come first, picked people drop out", () => {
  expect(pickCandidates(people, "a", new Set()).map((p) => p.id)).toEqual([
    "U1",
    "U3",
    "U4",
    "U2",
  ]);
  expect(
    pickCandidates(people, "ad", new Set(["U1"])).map((p) => p.id),
  ).toEqual(["U4"]);
  expect(pickCandidates(people, "zz", new Set())).toEqual([]);
});

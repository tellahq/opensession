import { expect, test } from "bun:test";
import { isLibraryPageRoute, settingsRoute } from "../../lib/app-route";
import { defaultPlaceOf, type Place } from "../../lib/new-layout-place";
import type { SettingsSectionKey } from "../../lib/settings-sections";
import { placeNavGroups } from "./place-nav-model";

const PLACES: Place[] = ["sessions", "channels", "team", "support", "library"];

/** Every Settings section a place lists, by opening each row. */
function listedSections(): SettingsSectionKey[] {
  const opened: SettingsSectionKey[] = [];
  const navigation = {
    openSettings: (section?: SettingsSectionKey) => {
      if (section) opened.push(section);
    },
    openDocs: () => {},
    openLibrary: () => {},
  };
  for (const place of PLACES)
    for (const run of placeNavGroups(place, [], navigation) ?? [])
      for (const item of run) item.onClick();
  return opened;
}

test("every Settings section a place lists opens as a page of the app, not the Settings window", () => {
  const sections = listedSections();
  expect(sections).toContain("repos");
  for (const section of sections) {
    const route = settingsRoute(section);
    expect(isLibraryPageRoute(route)).toBe(true);
    expect(defaultPlaceOf(route)).toBe("library");
  }
});

test("the rest of Settings stays in the Settings window", () => {
  const route = settingsRoute("appearance");
  expect(isLibraryPageRoute(route)).toBe(false);
});

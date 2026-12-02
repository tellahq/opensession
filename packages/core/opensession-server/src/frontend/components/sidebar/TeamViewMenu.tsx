import { Button } from "../../ui/button";
import { Menu } from "../../ui/menu";
import { Tooltip } from "../../ui/tooltip";
import {
  setTeamGrouping,
  useTeamGrouping,
  type TeamGrouping,
} from "../../lib/team-grouping-pref";
import { IconDotsHorizontal } from "../icons";

const OPTIONS: ReadonlyArray<readonly [TeamGrouping, string]> = [
  ["list", "One list"],
  ["repo", "Split by repo"],
];

/**
 * The ⋯ beside the Team title: list who is working now in one list, or split
 * into a band per repo. The same ghost ⋯ Sessions keeps beside its heading.
 */
export function TeamViewMenu() {
  const grouping = useTeamGrouping();
  return (
    <Menu.Root>
      <Tooltip label="Team options">
        <Menu.Trigger
          render={
            <Button
              variant="ghost"
              aria-label="Team options"
              icon={<IconDotsHorizontal size={22} />}
            />
          }
        />
      </Tooltip>
      <Menu.Popup align="end">
        <Menu.RadioGroup
          value={grouping}
          onValueChange={(next) => {
            if (next === "list" || next === "repo") setTeamGrouping(next);
          }}
        >
          {OPTIONS.map(([value, label]) => (
            <Menu.RadioItem key={value} value={value} closeOnClick>
              <Menu.Label>{label}</Menu.Label>
              <Menu.Check on={grouping === value} />
            </Menu.RadioItem>
          ))}
        </Menu.RadioGroup>
      </Menu.Popup>
    </Menu.Root>
  );
}

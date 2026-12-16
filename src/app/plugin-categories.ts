import { msg } from "@lingui/core/macro";
import {
  ChartBarIcon,
  ChatsCircleIcon,
  CodeIcon,
  FileTextIcon,
  ListChecksIcon,
  MagnifyingGlassIcon,
  PaletteIcon,
  PuzzleIcon,
  RobotIcon,
  SmileyIcon,
  UsersIcon,
} from "../shared/design-system/icons";

const otherPluginCategory = {
  id: "other",
  label: msg`Other`,
  icon: PuzzleIcon,
} as const;

export const pluginCategoryDefinitions = [
  { id: "catch-up", label: msg`Search & catch up`, icon: MagnifyingGlassIcon },
  { id: "messaging", label: msg`Communication`, icon: ChatsCircleIcon },
  { id: "docs-files", label: msg`Documents`, icon: FileTextIcon },
  { id: "tasks-projects", label: msg`Work management`, icon: ListChecksIcon },
  { id: "agents", label: msg`Agents`, icon: RobotIcon },
  { id: "engineering", label: msg`Engineering`, icon: CodeIcon },
  { id: "data-insights", label: msg`Analytics`, icon: ChartBarIcon },
  { id: "people-communities", label: msg`Community`, icon: UsersIcon },
  { id: "customize", label: msg`Customization`, icon: PaletteIcon },
  { id: "just-for-fun", label: msg`Just for fun`, icon: SmileyIcon },
  otherPluginCategory,
] as const;

// Installed plugins may still publish the original discovery categories.
const legacyCategories = new Map<
  string,
  (typeof pluginCategoryDefinitions)[number]["id"]
>([
  ["communication", "messaging"],
  ["agent-tools", "agents"],
  ["developer-tools-and-integrations", "engineering"],
  ["people-and-communities", "people-communities"],
]);

export function pluginCategory(category: string | undefined) {
  const key = legacyCategories.get(category ?? "") ?? category;
  return (
    pluginCategoryDefinitions.find(({ id }) => id === key) ??
    otherPluginCategory
  );
}

// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { USAGE_CARD, usageOn } from "../../features/agents/standalone-sessions";
import { localization } from "../../features/localization/service";
import { apply } from "./index";
import manifest from "./manifest.json";

afterEach(() => {
  localization.setLocale("en-US");
});

it("registers the card runtimes ask before they record a one-off turn", () => {
  const registered: string[] = [];
  apply({
    settingsCards: {
      register: (card: { id: string }) => {
        registered.push(`${manifest.id}/${card.id}`);
        return () => {};
      },
    },
    conversation: { registerTool: () => {} },
    effect: (body: () => () => void) => body(),
  } as never);
  expect(registered).toEqual([USAGE_CARD]);
  const cards = new Set<string>();
  const on = usageOn({ has: (key) => cards.has(key) });
  expect(on()).toBe(false);
  cards.add(USAGE_CARD);
  expect(on()).toBe(true);
});

it("renames the Usage card when the language changes", () => {
  const titles: string[] = [];
  const removes: (() => void)[] = [];
  const cleanups: (() => void)[] = [];
  apply({
    settingsCards: {
      register: (card: { id: string; title: string }) => {
        titles.push(card.title);
        const remove = vi.fn();
        removes.push(remove);
        return remove;
      },
    },
    conversation: { registerTool: () => {} },
    effect: (body: () => () => void) => void cleanups.push(body()),
  } as never);
  expect(titles).toEqual(["Usage"]);
  localization.setLocale("ru-RU");
  expect(titles).toEqual(["Usage", "Использование"]);
  // The startup registration leaves before the renamed one takes its place.
  expect(removes[0]).toHaveBeenCalledOnce();
  for (const cleanup of cleanups) cleanup();
});

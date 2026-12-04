import { openPage } from "../browser/navigation.mjs";
import {
  addMember,
  composer,
  createChannel,
  expect,
  sidebar,
  test,
  unique,
} from "./fixture.mjs";

test("a live mention and a direct message each reach the other user's Activity exactly once", async ({
  user,
}) => {
  const brook = unique("Brook");
  const a = await user(unique("Avery"));
  const b = await user(brook);
  const channel = unique("live");
  await createChannel(a.page, channel);
  await addMember(a.page, channel, brook);
  // Brook watches Activity before anything is sent, so both rows arrive live.
  await openPage(b.page, "Activity");
  const activity = b.page.getByRole("list", { name: "Activity", exact: true });

  const mentionBrook = async (text) => {
    const box = composer(a.page, channel);
    await box.pressSequentially(`@${brook.slice(0, 8)}`);
    await a.page
      .getByRole("listbox", { name: "Mention suggestions" })
      .getByRole("option", { name: brook, exact: true })
      .click();
    await box.pressSequentially(` ${text}`);
    await box.press("Enter");
  };
  const mention = unique("mention");
  await mentionBrook(mention);

  const direct = unique("direct");
  const dms = sidebar(a.page).locator('[data-sidebar-section="dms"]');
  await dms.locator("summary").hover();
  await dms.getByRole("button", { name: "New message", exact: true }).click();
  await a.page
    .getByRole("combobox", { name: "Message recipients" })
    .fill(brook);
  await a.page
    .getByRole("listbox", { name: "People" })
    .getByRole("option", { name: brook, exact: true })
    .click();
  const compose = a.page
    .getByRole("form", { name: /^Send a message to / })
    .getByRole("textbox");
  await compose.fill(direct);
  await compose.press("Enter");

  const rows = activity.getByRole("listitem");
  await expect(rows.filter({ hasText: mention })).toHaveCount(1);
  await expect(rows.filter({ hasText: direct })).toHaveCount(1);
  // The relay delivers in order, so once a later mention arrives, any
  // duplicate of the first two would already be here.
  await sidebar(a.page)
    .getByRole("button", { name: channel, exact: true })
    .click();
  const later = unique("later");
  await mentionBrook(later);
  await expect(rows.filter({ hasText: later })).toHaveCount(1);
  await expect(rows.filter({ hasText: mention })).toHaveCount(1);
  await expect(rows.filter({ hasText: direct })).toHaveCount(1);
});

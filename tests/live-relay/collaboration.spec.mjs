import {
  addMember,
  createChannel,
  expect,
  history,
  send,
  sidebar,
  test,
  unique,
} from "./fixture.mjs";

test("a channel created, shared and renamed reaches the other user live, and messages go both ways", async ({
  user,
}) => {
  const brook = unique("Brook");
  const a = await user(unique("Avery"));
  const b = await user(brook);
  const channel = unique("live");
  await createChannel(a.page, channel);
  await addMember(a.page, channel, brook);
  // Membership (kind 39002) arrives on Brook's open socket; no reload.
  await sidebar(b.page)
    .getByRole("button", { name: channel, exact: true })
    .click();

  // A rename is a kind 39000 update that Brook's sidebar applies live.
  const renamed = unique("renamed");
  await a.page.getByRole("button", { name: "Channel actions" }).click();
  await a.page.getByRole("menuitem", { name: "View channel details" }).click();
  await a.page.getByRole("button", { name: "Edit channel name" }).click();
  const field = a.page.getByRole("textbox", { name: "Name", exact: true });
  await field.fill(renamed);
  await field.press("Enter");
  await expect(
    sidebar(b.page).getByRole("button", { name: renamed, exact: true }),
  ).toBeVisible();

  await send(b.page, renamed, "hello from Brook");
  await expect(history(a.page).getByText("hello from Brook")).toBeVisible();
  await send(a.page, renamed, "hello from Avery");
  await expect(history(b.page).getByText("hello from Avery")).toBeVisible();
});

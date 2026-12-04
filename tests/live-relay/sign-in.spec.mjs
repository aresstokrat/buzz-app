import {
  createChannel,
  expect,
  history,
  send,
  sidebar,
  test,
  unique,
} from "./fixture.mjs";

test("a member signs in over real wss:// and NIP-42, and what they post comes back from the relay", async ({
  user,
}) => {
  // The fixture joins by URL and publishes a profile, as a person does.
  const { page } = await user(unique("Avery"));
  await expect(
    page.getByRole("button", { name: "Community switcher: localhost:3443" }),
  ).toBeVisible();
  await expect(
    page.getByRole("img", { name: "Your status: Online" }),
  ).toBeVisible();
  const channel = unique("live");
  await createChannel(page, channel);
  const text = unique("stored");
  await send(page, channel, text);
  await expect(history(page).getByText(text)).toBeVisible();
  // After a reload the app reconnects and the channel and message are still there.
  await page.reload();
  await sidebar(page)
    .getByRole("button", { name: channel, exact: true })
    .click();
  await expect(history(page).getByText(text)).toBeVisible();
});

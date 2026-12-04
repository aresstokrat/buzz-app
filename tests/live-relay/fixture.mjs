// Two-user journeys against the real relay that .github/live-relay/compose.yml
// starts. Each user is the built app plus the production broker, signing with
// its own key over real wss:// and NIP-98 HTTP. Nothing upstream is modeled.
import react from "@vitejs/plugin-react";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { generateSecretKey, getPublicKey } from "nostr-tools";
import { relayBrokerPlugin } from "../../browser-host/relay-broker.mjs";
import {
  gripTipKey,
  sidebarTourKey,
} from "../../src/bundled/channels/seen-keys.ts";
import { test as base, expect } from "../browser/playwright-test.mjs";
import { build, preview } from "../browser/vite-server.mjs";
import { diffHighlighterAliases } from "../../scripts/diff-highlighter-aliases.mjs";

export { expect };
export const relayUrl = process.env.BUZZ_E2E_RELAY_URL;
const aliases = JSON.stringify({ primary: relayUrl });
const root = fileURLToPath(new URL("../../", import.meta.url));

// Names are unique per run, so a local relay can be reused between runs.
export const unique = (prefix) =>
  `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export const sidebar = (page) =>
  page.getByRole("navigation", { name: "Subscribed channels" });

export async function createChannel(page, name, { private: closed } = {}) {
  const channels = sidebar(page).locator('[data-sidebar-section="channels"]');
  await channels.locator("summary").hover();
  await channels.getByRole("button", { name: "Create channel" }).click();
  const dialog = page.getByRole("dialog", { name: "Create a channel" });
  await dialog.getByRole("textbox", { name: "Name" }).fill(name);
  if (closed) {
    await dialog.getByRole("switch", { name: "Private" }).click();
    await page.getByRole("button", { name: "Continue", exact: true }).click();
  }
  await dialog.getByRole("button", { name: "Create channel" }).click();
  await expect(composer(page, name)).toBeVisible();
}

// Private channels show a lock where open ones show #.
export const composer = (page, channel) =>
  page
    .getByRole("form", { name: `Send a message to ${channel}` })
    .getByRole("textbox");

export async function addMember(page, channel, name) {
  await page
    .getByRole("button", { name: `Manage members of ${channel}` })
    .click();
  const dialog = page.getByRole("dialog", { name: "Manage members" });
  await dialog
    .getByRole("searchbox", { name: "Search people and agents" })
    .fill(name);
  await dialog
    .getByRole("button", { name: new RegExp(`^Add ${name} \\(.*\\)$`) })
    .click();
  await expect(
    dialog.getByRole("button", {
      name: new RegExp(`^Open profile for ${name} .*member`),
    }),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Done" }).click();
}

export async function send(page, channel, text) {
  const box = composer(page, channel);
  await box.fill(text);
  await box.press("Enter");
}

export const history = (page) =>
  page.getByRole("region", { name: "Channel message history" });

export const test = base.extend({
  compiledApp: [
    // biome-ignore lint/correctness/noEmptyPattern: Playwright requires a destructured fixture argument.
    async ({}, use) => {
      const directory = await mkdtemp(join(tmpdir(), "buzz-live-relay-"));
      const config = {
        root,
        mode: "production",
        configFile: false,
        envFile: false,
        logLevel: "error",
        plugins: [react()],
        resolve: { alias: diffHighlighterAliases },
        worker: { format: "es" },
        define: {
          "import.meta.env.VITE_BUZZ_LIVE": '"1"',
          "import.meta.env.VITE_BUZZ_COMMUNITY_ALIASES":
            JSON.stringify(aliases),
        },
        build: { outDir: join(directory, "dist"), emptyOutDir: true },
      };
      try {
        await build(config);
        await use(config);
      } finally {
        await rm(directory, { recursive: true, force: true });
      }
    },
    { scope: "worker" },
  ],
  // Opens the app for a new user. Every test gets fresh keys, so tests never
  // share relay state beyond the community itself.
  user: async ({ compiledApp, browser }, use) => {
    const opened = [];
    await use(async (name) => {
      const secret = generateSecretKey();
      const pubkey = getPublicKey(secret);
      const broker = relayBrokerPlugin({
        archiveFile: ":memory:",
        relayUrl,
        communityAliases: aliases,
        identity: () => secret,
        agentLibrary: () => ({ definitions: [], identities: [] }),
      });
      const server = await preview({
        ...compiledApp,
        plugins: [
          {
            name: "live-relay-broker",
            configurePreviewServer: (server) => broker.configureServer(server),
          },
        ],
        preview: { host: "127.0.0.1", port: 0, strictPort: true },
      });
      const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
      const context = await browser.newContext({
        locale: "en-US",
        timezoneId: "UTC",
        viewport: { width: 1440, height: 950 },
      });
      opened.push({ context, server });
      await context.addInitScript(
        ({ pubkey, name, seenKeys }) => {
          const key = `buzz-client.v1:${pubkey}`;
          if (!localStorage.getItem(key))
            localStorage.setItem(
              key,
              JSON.stringify({
                profile: { name, picture: "" },
              }),
            );
          for (const seen of seenKeys)
            localStorage.setItem(`buzz.seen.v1:${pubkey}:${seen}`, "1");
        },
        { pubkey, name, seenKeys: [sidebarTourKey, gripTipKey] },
      );
      const page = await context.newPage();
      await page.goto(origin);
      // Sign in the way a person does: join by URL, then publish a profile.
      await page
        .getByRole("textbox", { name: "Invite link or community URL" })
        .fill(relayUrl);
      await page.getByRole("button", { name: "Join", exact: true }).click();
      await page.getByRole("button", { name: "Continue" }).click();
      await page
        .getByRole("button", { name: "Publish profile & open" })
        .click();
      await expect(
        page.getByRole("button", { name: /^Community switcher:/ }),
      ).toBeVisible();
      return { page, pubkey, secret };
    });
    for (const { context, server } of opened) {
      await context.close();
      server.httpServer.closeAllConnections();
      await new Promise((resolve) => server.httpServer.close(resolve));
    }
  },
});

import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { finalizeEvent } from "nostr-tools";
import {
  addMember,
  createChannel,
  expect,
  history,
  relayUrl,
  send,
  sidebar,
  test,
  unique,
} from "./fixture.mjs";

// Use the workflow's COMPOSE_FILE so nightly runs keep the :main image.
const files = process.env.COMPOSE_FILE
  ? []
  : [
      "-f",
      fileURLToPath(
        new URL("../../.github/live-relay/compose.yml", import.meta.url),
      ),
    ];
const relay = (...command) =>
  promisify(execFile)("docker", ["compose", ...files, ...command, "relay"]);

test("after a relay restart both users reconnect and exchange messages live again", async ({
  user,
}) => {
  // Each reconnect may back off up to 30s, so allow for two slow ones.
  test.setTimeout(150_000);
  const brook = unique("Brook");
  const a = await user(unique("Avery"));
  const b = await user(brook);
  const channel = unique("live");
  await createChannel(a.page, channel);
  await addMember(a.page, channel, brook);
  await sidebar(b.page)
    .getByRole("button", { name: channel, exact: true })
    .click();
  await send(a.page, channel, "before the restart");
  await expect(history(b.page).getByText("before the restart")).toBeVisible();

  const retry = history(a.page).getByRole("button", { name: "Retry" });
  await relay("stop");
  try {
    // Sent while the relay is down, the message fails and offers a retry.
    await send(a.page, channel, "during the outage");
    await expect(retry).toBeVisible({ timeout: 30_000 });
  } finally {
    await relay("up", "--wait", "--no-recreate");
  }
  await retry.click();
  await expect(retry).toBeHidden();
  // Brook's socket reconnects on its own and gets the retried message live.
  await expect(history(b.page).getByText("during the outage")).toBeVisible({
    timeout: 60_000,
  });
  await send(b.page, channel, "after the restart");
  await expect(history(a.page).getByText("after the restart")).toBeVisible({
    timeout: 60_000,
  });
});

test("an outsider can't read a private channel's history", async ({ user }) => {
  const a = await user(unique("Avery"));
  const channel = unique("private");
  await createChannel(a.page, channel, { private: true });
  const secret = unique("secret");
  await send(a.page, channel, secret);
  await expect(history(a.page).getByText(secret)).toBeVisible();
  const { channelId } = JSON.parse(
    new URLSearchParams(new URL(a.page.url()).hash.slice(1)).get("buzz"),
  );

  // Any signed-in key may connect to this open relay; only channel
  // membership grants reads.
  const read = async (key) => {
    const socket = new WebSocket(relayUrl.replace(/^https:/, "wss:"));
    const events = [];
    let closed;
    await new Promise((resolve, reject) => {
      socket.onerror = reject;
      socket.onclose = () => reject(new Error("socket closed before EOSE"));
      socket.onmessage = ({ data }) => {
        const [type, ...rest] = JSON.parse(data);
        if (type === "AUTH")
          socket.send(
            JSON.stringify([
              "AUTH",
              finalizeEvent(
                {
                  kind: 22242,
                  created_at: Math.floor(Date.now() / 1000),
                  tags: [
                    ["relay", relayUrl.replace(/^https:/, "wss:")],
                    ["challenge", rest[0]],
                  ],
                  content: "",
                },
                key,
              ),
            ]),
          );
        if (type === "OK" && !rest[1]) reject(new Error(`AUTH: ${rest[2]}`));
        if (type === "OK")
          socket.send(
            JSON.stringify(["REQ", "h", { "#h": [channelId], kinds: [9] }]),
          );
        if (type === "EVENT") events.push(rest[1].content);
        if (type === "CLOSED") closed = rest[1];
        if (type === "EOSE" || type === "CLOSED") resolve();
      };
    });
    socket.close();
    return { events, closed };
  };
  expect((await read(a.secret)).events).toContain(secret);
  // Casey has signed in to the community but isn't in the channel.
  const casey = await user(unique("Casey"));
  expect(await read(casey.secret)).toEqual({
    events: [],
    closed: "restricted: not a channel member",
  });
});

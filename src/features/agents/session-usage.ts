import { relayOrigin } from "../communities/destination";
import { createCacheDatabase } from "../relay/cache-idb";
import { relayPartition } from "../relay/partition";
import type { Agent, SessionUsage } from "./service";

/** `session` with its revision: a digest of all it reports, so two reads that
 * saw the same usage get the same one. */
export async function withRevision(
  session: Omit<SessionUsage, "revision">,
): Promise<SessionUsage> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(JSON.stringify(session)),
  );
  const revision = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  return { ...session, revision };
}

/** Runs each `work` once one of `places` is free. */
export function limited(places: number) {
  let busy = 0;
  const waiting: (() => void)[] = [];
  return async <T>(work: () => Promise<T>) => {
    if (busy >= places)
      await new Promise<void>((resolve) => waiting.push(resolve));
    else busy += 1;
    try {
      return await work();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else busy -= 1;
    }
  };
}

/** `sessions` with each one's `wake` filled in from `starts`, the saved
 * starts of the harness's sessions, and its revision taken again to cover it.
 * A session with no saved wake, or none saved at all, is returned as it is. */
export function withWakes(
  sessions: readonly SessionUsage[],
  starts: readonly Readonly<{ id: string; wake?: string }>[],
): Promise<SessionUsage[]> {
  const wakes = new Map(
    starts.flatMap(({ id, wake }) => (wake ? [[id, wake] as const] : [])),
  );
  return Promise.all(
    sessions.map((session) => {
      const wake = wakes.get(session.id);
      if (!wake) return session;
      const { revision: _revision, ...usage } = session;
      return withRevision({ ...usage, wake });
    }),
  );
}

/** `sessions` with each one's `launcherSessionId` filled in from `ids`,
 * keyed by harness session id, and its revision taken again to cover it.
 * Sessions with no saved id are returned as they are. */
export function withLauncherSessionIds(
  sessions: readonly SessionUsage[],
  ids: ReadonlyMap<string, string>,
): Promise<SessionUsage[]> {
  if (!ids.size) return Promise.resolve([...sessions]);
  return Promise.all(
    sessions.map((session) => {
      const launcherSessionId = ids.get(session.id);
      if (!launcherSessionId) return session;
      const { revision: _revision, ...usage } = session;
      return withRevision({ ...usage, launcherSessionId });
    }),
  );
}

/** What a usage read kept for one key, and the stamp of the source it was
 * read from: it holds while the source's stamp is the same. */
export type Saved<T> = Readonly<{ stamp: string; value: T }>;
/** What usage reads keep across restarts, for one community and viewer. A
 * cache: reads that cannot reach it read their sources instead. */
export type UsageCache = Readonly<{
  /** The kept entries whose keys start with `prefix`. */
  load<T>(harness: string, prefix: string): Promise<Map<string, Saved<T>>>;
  save(harness: string, key: string, stamp: string, value: unknown): void;
}>;

const USAGE_DB = "buzz-usage-v1";
const ENTRIES = "entries";
/** How long an entry outlives its last write: a session whose transcript its
 * harness deleted still counts, for at most this long. */
const KEEP_MS = 365 * 24 * 60 * 60 * 1000;

type Entry = {
  scope: string;
  harness: string;
  key: string;
  stamp: string;
  value: unknown;
  savedAt: number;
};

let usageDb: ReturnType<typeof createCacheDatabase> | undefined;
const usageDatabase = () =>
  (usageDb ??= createCacheDatabase(USAGE_DB, 1, (db) => {
    db.createObjectStore(ENTRIES, { keyPath: ["scope", "harness", "key"] });
  }));

const caches = new Map<string, UsageCache>();
/** The usage cache of the community and viewer `agent` reads for. */
export function usageCache(agent: Pick<Agent, "relay" | "owner">) {
  const scope = relayPartition(relayOrigin(agent.relay), agent.owner);
  const found = caches.get(scope) ?? scopeCache(scope);
  caches.set(scope, found);
  return found;
}

function scopeCache(scope: string): UsageCache {
  let pending: Entry[] = [];
  const flush = () => {
    const entries = pending;
    pending = [];
    void usageDatabase()
      .transact<void>("readwrite", ENTRIES, (tx) => {
        const store = tx.objectStore(ENTRIES);
        for (const entry of entries) store.put(entry);
      })
      .catch(() => {});
  };
  return {
    load: <T>(harness: string, prefix: string) =>
      usageDatabase()
        .transact<Map<string, Saved<T>>>("readwrite", ENTRIES, (tx, done) => {
          const found = new Map<string, Saved<T>>();
          done(found);
          const expired = Date.now() - KEEP_MS;
          const step = (cursor: IDBCursorWithValue | null) => {
            if (!cursor) return;
            const entry = cursor.value as Entry;
            if (entry.savedAt < expired) cursor.delete();
            else
              found.set(entry.key, {
                stamp: entry.stamp,
                value: entry.value as T,
              });
            cursor.continue();
          };
          const request = tx
            .objectStore(ENTRIES)
            .openCursor(
              IDBKeyRange.bound(
                [scope, harness, prefix],
                [scope, harness, `${prefix}\uffff`],
              ),
            );
          request.onsuccess = () => step(request.result);
        })
        .catch(() => new Map<string, Saved<T>>()),
    save(harness, key, stamp, value) {
      if (!pending.length) setTimeout(flush);
      pending.push({ scope, harness, key, stamp, value, savedAt: Date.now() });
    },
  };
}

/** Forgets everything usage reads kept for `scope`. */
export async function purgeUsageCache(scope: string) {
  if (typeof indexedDB === "undefined") return;
  await usageDatabase().transact<void>("readwrite", ENTRIES, (tx) => {
    tx.objectStore(ENTRIES).delete(IDBKeyRange.bound([scope], [scope, []]));
  });
}

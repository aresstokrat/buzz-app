import { useLingui } from "@lingui/react/macro";
import { useEffect, useRef, useState, type ComponentProps } from "react";
import type { RelaySession } from "../relay/session";
import type { KitEntry, Lineup } from "../channel-templates/model";
import { emptyLineup, parseLineup } from "../channel-templates/model";
import { Button } from "../../shared/design-system/ui/Button";
import type { Dialog } from "../../shared/design-system/ui/Dialog";
import { Select } from "../../shared/design-system/ui/Select";
import { Input } from "../../shared/design-system/ui/Input";
import { Field } from "../../shared/design-system/ui/Field";
import { readView, writeView } from "../../shared/view-state";
import {
  emptyWorkspace,
  readWorkspace,
  projectTemplateId,
  projectDefault,
  projectTemplate,
  workspaceCanvas,
  type Workspace,
} from "./workspace";
import { useLifetime } from "./Lifetime";
import { msg } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";

const draftClearFailed = msg`Saved settings loaded, but the old draft couldn’t be cleared on this device.`;
const draftSaveFailed = msg`Your draft couldn’t be saved on this device. No new changes were sent.`;
const projectDraftClearFailed = msg`Workspace defaults are confirmed, but the saved draft couldn’t be cleared on this device.`;
const confirmedCanvasWriteFailed = msg`The confirmed Canvas revision couldn’t be saved on this device. Name and lifetime were not sent; keep this dialog open to retry.`;
const chatDraftClearFailed = msg`Changes are confirmed, but the saved draft couldn’t be cleared on this device. Retry to finish without resending confirmed changes.`;
const defaultsUnavailable = msg`Workspace defaults are unavailable.`;
import {
  ChatInstructions,
  ChatSettingsDialog,
  instructionsCanvas,
} from "./ChatSettingsDialog";
import { ChannelDurationField } from "../../bundled/channels/ChannelDurationField";

type Target =
  | { kind: "project"; id: string; name: string }
  | { kind: "chat"; id: string; name: string };
class CanvasSettingsError extends Error {}

export function WorkspaceSettings({
  session,
  scope,
  target,
  close,
  signal,
  finalFocus,
}: {
  session: RelaySession;
  scope: string;
  target: Target;
  close(): void;
  signal?: AbortSignal | undefined;
  finalFocus?: ComponentProps<typeof Dialog>["finalFocus"];
}) {
  const { t } = useLingui();
  const [workspace, setWorkspace] = useState<Workspace>(emptyWorkspace);
  const [raw, setRaw] = useState<string>();
  const [base, setBase] = useState<string>();
  const [recipeId, setRecipeId] = useState("");
  const [lineup, setLineup] = useState<Lineup>(emptyLineup);
  const [entries, setEntries] = useState<readonly KitEntry[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loadingCanvas, setLoadingCanvas] = useState(false);
  // Partial confirmation carries the captured raw failure behind a translated prefix.
  const [error, setError] = useState<
    | string
    | MessageDescriptor
    | { confirmedFailure: string | MessageDescriptor }
    | null
  >(null);
  // Semantic feedback, translated at render so a locale change re-renders it.
  const [draftConflict, setDraftConflict] = useState(false);
  const [partialStatus, setPartialStatus] = useState<
    | "not-loaded"
    | "unsaved"
    | null
  >(null);
  const [canvasError, setCanvasError] = useState(false);
  const [reloadConfirmed, setReloadConfirmed] = useState(false);
  const [selectedTemplate, setSelectedTemplate] = useState("");
  const alive = useRef(true);
  const inFlight = useRef(false);
  const confirmedCanvas = useRef("");
  // What reopening would show: the saved settings, or this device's kept draft.
  const kept = useRef("");
  const snapshot = (canvas: string | undefined, { agents, teamIds }: Lineup) =>
    JSON.stringify([canvas, agents, teamIds]);
  const canvasAvailable =
    target.kind === "project" || !!session.canvas?.available;
  const lifetime = useLifetime({
    session,
    id: target.id,
    signal,
    enabled: target.kind === "chat" && !!session.channelDetails?.available,
  });
  const active = () => alive.current && !signal?.aborted;
  // Persisted draft keys predate Solo; a chat's draft keeps its old prefix.
  const key = `solo:workspace-draft:${target.kind}:${target.id}`;
  const adopt = (canvas: string) => {
    try {
      setWorkspace(readWorkspace(canvas));
      setRaw(undefined);
    } catch {
      setRaw(canvas);
    }
  };
  const load = async (replace = false) => {
    if (inFlight.current || !canvasAvailable || !active()) return;
    inFlight.current = true;
    setLoadingCanvas(true);
    setError(null);
    setDraftConflict(false);
    setCanvasError(false);
    try {
      let content = "",
        revision: string | undefined,
        defaults = emptyLineup();
      if (target.kind === "project") {
        await session.channelKit.refresh();
        if (!active()) return;
        const kit = session.channelKit.snapshot();
        if (kit.status !== "ready") {
          // The raw external state error stays verbatim; the owned message only fills the nullish gap.
          if (alive.current) {
            setError(kit.error ?? defaultsUnavailable);
            setCanvasError(true);
          }
          return;
        }
        const id = await projectTemplateId(target.id);
        if (!active()) return;
        // Tombstones still own the revision even though they supply no defaults.
        const entry = kit.entries.find(
          (entry) =>
            entry.record.value.type === "template" &&
            entry.record.value.id === id,
        );
        const template = projectDefault(kit.entries, target.id, id);
        setRecipeId(id);
        setEntries(kit.entries);
        defaults = template ?? emptyLineup();
        setLineup(defaults);
        content = template?.canvas ?? "";
        revision = entry?.eventId;
      } else {
        const head = await session.canvas.read(target.id);
        if (!active()) return;
        content = head?.content ?? "";
        revision = head?.id;
      }
      confirmedCanvas.current = content;
      const saved = replace ? null : readView<unknown>(scope, key, null);
      let adopted = content;
      if (
        saved &&
        typeof saved === "object" &&
        "canvas" in saved &&
        typeof saved.canvas === "string" &&
        "base" in saved &&
        (saved.base === null || typeof saved.base === "string")
      ) {
        if (target.kind === "project" && "lineup" in saved) {
          defaults = parseLineup(saved.lineup);
          setLineup(defaults);
        }
        adopt(saved.canvas);
        adopted = saved.canvas;
        setBase(saved.base ?? undefined);
        if ((saved.base ?? undefined) !== revision) {
          setDraftConflict(true);
          setCanvasError(true);
        }
      } else {
        adopt(content);
        setBase(revision);
      }
      kept.current = snapshot(adopted, defaults);
      setLoaded(true);
      setReloadConfirmed(false);
      if (replace && !writeView(scope, key, null)) {
        // One owned diagnostic; the raw kit/external errors keep their catch.
        if (alive.current) {
          setError(draftClearFailed);
          setCanvasError(true);
        }
        return;
      }
    } catch (reason) {
      if (alive.current) {
        setError(reason instanceof Error ? reason.message : String(reason));
        setCanvasError(true);
      }
    } finally {
      inFlight.current = false;
      if (alive.current) setLoadingCanvas(false);
    }
  };
  // The dialog is keyed by destination; live reads must not rebase a draft.
  // biome-ignore lint/correctness/useExhaustiveDependencies: load runs once for this keyed dialog.
  useEffect(() => {
    alive.current = true;
    void load();
    return () => {
      alive.current = false;
    };
  }, []);
  const save = async () => {
    if (!active() || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    setDraftConflict(false);
    setPartialStatus(null);
    let canvasConfirmed = false;
    try {
      if (lifetime.checkOnly) {
        // Checking an uncertain details write never publishes pending Canvas edits.
        await lifetime.run("check");
        if (!active()) return;
        if (canvasAvailable && !loaded) {
          setPartialStatus("not-loaded");
          return;
        }
        if (
          loaded &&
          (raw ?? workspaceCanvas(workspace)) !== confirmedCanvas.current
        ) {
          setPartialStatus("unsaved");
          return;
        }
      } else {
        // Validate both drafts before admitting either publication.
        const canvas = loaded
          ? raw === undefined
            ? workspaceCanvas(workspace)
            : workspaceCanvas({ folders: [], canvas: raw })
          : undefined;
        if (lifetime.changed && lifetime.blocked)
          throw new Error(
            lifetime.invalid ||
              t`Reload chat details before saving name or lifetime.`,
          );
        if (
          canvas !== undefined &&
          !writeView(scope, key, { canvas, base: base ?? null, lineup })
        ) {
          // One owned diagnostic; canvasConfirmed is still false, so no prefix.
          if (active()) {
            setError(draftSaveFailed);
            setCanvasError(true);
          }
          return;
        }
        if (canvas !== undefined) kept.current = snapshot(canvas, lineup);
        if (
          canvas !== undefined &&
          (target.kind === "project" || canvas !== confirmedCanvas.current)
        ) {
          if (target.kind === "project") {
            const template = projectTemplate(
              session.scope,
              recipeId,
              target.name,
              { ...lineup, canvas },
            );
            try {
              await session.channelKit.save(template, base);
            } catch (reason) {
              throw new CanvasSettingsError(
                reason instanceof Error ? reason.message : String(reason),
              );
            }
          } else {
            const selected = await session.canvas
              .save(target.id, canvas, base)
              .catch((reason) => {
                throw new CanvasSettingsError(
                  reason instanceof Error ? reason.message : String(reason),
                );
              });
            confirmedCanvas.current = selected.content;
            setBase(selected.id);
            canvasConfirmed = true;
            if (
              !writeView(scope, key, {
                canvas: selected.content,
                base: selected.id,
                lineup,
              })
            ) {
              // The confirmed write failed locally; its text renders behind the saved prefix.
              if (active()) {
                setError({ confirmedFailure: confirmedCanvasWriteFailed });
                setCanvasError(true);
              }
              return;
            }
          }
        }
        // Canvas operations remain session-owned; the visit fences only later admission.
        if (!active()) return;
        if (lifetime.changed) await lifetime.run("save");
      }
      if (!active()) return;
      if (loaded && !writeView(scope, key, null)) {
        if (target.kind === "project") {
          // One owned diagnostic; canvasConfirmed is never true for project.
          if (active()) {
            setError(projectDraftClearFailed);
            setCanvasError(true);
          }
          return;
        }
        // One owned diagnostic; the saved prefix applies only when the Canvas was confirmed.
        if (active()) {
          setError(
            canvasConfirmed
              ? { confirmedFailure: chatDraftClearFailed }
              : chatDraftClearFailed,
          );
          setCanvasError(true);
        }
        return;
      }
      close();
    } catch (reason) {
      if (active()) {
        const failure = reason instanceof Error ? reason.message : String(reason);
        // The raw failure stays verbatim; the prefix translates at render.
        setError(canvasConfirmed ? { confirmedFailure: failure } : failure);
        setCanvasError(reason instanceof CanvasSettingsError);
      }
    } finally {
      inFlight.current = false;
      if (alive.current) setBusy(false);
    }
  };
  const templates = entries.flatMap((entry) =>
    !entry.record.deleted &&
    entry.record.value.type === "template" &&
    !entry.record.value.id.startsWith("session-section-") &&
    !entry.record.value.id.startsWith("me-section-")
      ? [entry.record.value]
      : [],
  );
  // The partial-confirmation arm discriminates on `error` itself; one outer alert.
  const renderError = (value: typeof error) => {
    if (!value || typeof value === "string") return value;
    if ("confirmedFailure" in value) {
      const body = value.confirmedFailure;
      const failure = typeof body === "string" ? body : t(body);
      return t`Workspace and Canvas saved. ${failure}`;
    }
    return t(value);
  };
  return (
    <ChatSettingsDialog
      finalFocus={finalFocus}
      close={close}
      dirty={
        // An uncertain details save stays with its owner and reopens to be checked.
        (lifetime.changed && !lifetime.checkOnly) ||
        (loaded &&
          snapshot(instructionsCanvas(workspace, raw), lineup) !== kept.current)
      }
      busy={busy || lifetime.busy}
      title={target.kind === "project" ? t`Workspace settings` : undefined}
      saveLabel={
        lifetime.checkOnly
          ? t`Check save status`
          : target.kind === "project"
            ? t`Save defaults`
            : t`Save changes`
      }
      saveLoading={busy || lifetime.busy || loadingCanvas}
      saveDisabled={
        loadingCanvas ||
        !!signal?.aborted ||
        (!loaded && !lifetime.eligible) ||
        (lifetime.available &&
          !lifetime.checkOnly &&
          (lifetime.changed || !loaded || lifetime.unrelatedAttempt) &&
          (lifetime.blocked || !!lifetime.invalid))
      }
      onSave={() => void save()}
    >
      {lifetime.available && lifetime.base && (
        <Field label={t`Chat name`} error={lifetime.nameError}>
          <Input
            value={lifetime.name}
            placeholder={lifetime.base.name}
            disabled={busy || lifetime.busy || lifetime.blocked}
            onChange={(event) => lifetime.changeName(event.target.value)}
          />
        </Field>
      )}
      {loaded && (
        <>
          {target.kind === "project" && templates.length > 0 && (
            <Select
              label={t`Start from a template`}
              variant="field"
              value={selectedTemplate}
              groups={[
                {
                  label: "",
                  options: [
                    { value: "", label: t`Custom settings` },
                    ...templates.map((template) => ({
                      value: template.id,
                      label: template.name,
                    })),
                  ],
                },
              ]}
              onValueChange={(id) => {
                const template = templates.find(
                  (template) => template.id === id,
                );
                if (template) {
                  setLineup(template);
                  adopt(template.canvas);
                }
                if (!id) setLineup(emptyLineup());
                setSelectedTemplate(id);
              }}
            />
          )}
          <ChatInstructions
            workspace={workspace}
            onWorkspaceChange={setWorkspace}
            raw={raw}
            onRawChange={setRaw}
          />
          {target.kind === "project" &&
            (lineup.agents.length > 0 || lineup.teamIds.length > 0) && (
              <p className="text-secondary">
                {t`The selected template’s agents and teams are also included in new chats.`}
              </p>
            )}
          {canvasError && (
            <Button
              variant="ghost"
              onClick={() => {
                if (reloadConfirmed) void load(true);
                else setReloadConfirmed(true);
              }}
            >
              {reloadConfirmed
                ? t`Discard draft and reload saved settings`
                : t`Review saved settings`}
            </Button>
          )}
        </>
      )}
      {canvasAvailable && !loaded && !loadingCanvas && (
        <Button onClick={() => void load()}>{t`Retry settings`}</Button>
      )}
      {!canvasAvailable && (
        <p role="status">{t`Workspace and Canvas are unavailable.`}</p>
      )}
      {lifetime.available && (
        <>
          {lifetime.base ? (
            <ChannelDurationField
              label={t`Lifetime`}
              temporary={lifetime.ttl !== undefined}
              ttlSeconds={lifetime.temporaryTtl}
              disabled={busy || lifetime.busy || lifetime.blocked}
              error={lifetime.lifetimeError}
              onChange={lifetime.change}
            />
          ) : (
            !lifetime.error && <p role="status">{t`Loading chat details…`}</p>
          )}
          {lifetime.base && !lifetime.eligible && (
            <p role="status">
              {t`Only a chat you can edit can change its name or lifetime.`}
            </p>
          )}
          {lifetime.unrelatedAttempt && (
            <p role="status">
              {t`Finish the existing channel details change before editing the chat name or lifetime.`}
            </p>
          )}
          {lifetime.error &&
            !(
              (typeof error === "string" && error.includes(lifetime.error)) ||
              (error !== null &&
                typeof error === "object" &&
                "confirmedFailure" in error &&
                typeof error.confirmedFailure === "string" &&
                error.confirmedFailure.includes(lifetime.error))
            ) && (
            <p role="alert">{lifetime.error}</p>
          )}
          {lifetime.error && !lifetime.checkOnly && (
            <Button
              disabled={busy || lifetime.busy || !!signal?.aborted}
              onClick={() =>
                void lifetime
                  .run("reload")
                  .then(() => {
                    if (!canvasError) setError(null);
                  })
                  .catch(() => {})
              }
            >
              {t`Reload chat details`}
            </Button>
          )}
        </>
      )}
      {partialStatus === "not-loaded" && (
        <p role="status">
          {t`Chat name and lifetime saved. Workspace and Canvas were not loaded; retry settings to review them.`}
        </p>
      )}
      {partialStatus === "unsaved" && (
        <p role="status">
          {t`Chat name and lifetime saved. Workspace and Canvas still have unsaved changes.`}
        </p>
      )}
      {draftConflict && (
        <p role="alert">
          {t`Saved settings changed while this draft was open. Your draft is kept; copy it before reloading.`}
        </p>
      )}
      {error && <p role="alert">{renderError(error)}</p>}
      {canvasAvailable && loadingCanvas && !loaded && (
        <p role="status">{t`Loading settings…`}</p>
      )}
    </ChatSettingsDialog>
  );
}

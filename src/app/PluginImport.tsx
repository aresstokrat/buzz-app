import { msg } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";
import { useLingui } from "@lingui/react/macro";
import { SettingsGroup } from "../shared/design-system/ui/SettingsGroup";
import { Field } from "../shared/design-system/ui/Field";
import { Input } from "../shared/design-system/ui/Input";
import { Radio, RadioGroup } from "../shared/design-system/ui/RadioGroup";
import { Switch } from "../shared/design-system/ui/Switch";
import { Button } from "../shared/design-system/ui/Button";
import { LoadingRegion } from "../shared/design-system/ui/LoadingRegion";
import { Dialog } from "../shared/design-system/ui/Dialog";
import { readPluginFolder } from "./plugin-folder-drop";
import styles from "./PluginImport.module.css";
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useSyncExternalStore,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { FolderOpenIcon } from "../shared/design-system/icons/index";
import { PluginAccessReview } from "./PluginAccessReview";
import {
  sharedPluginUpdateChecks,
  pluginUpdateCheck,
  type PluginUpdateChecks,
} from "../plugins/update-checks";
import { gitScope } from "../plugins/git-scope";
import type { PluginManager } from "../plugins/manager";
import { samePluginRelease } from "../plugins/same-release";
import type { Catalog, ImportPreview, PluginInfo } from "../plugins/types";
import {
  pluginUpdateSource,
  updateSourceKey,
  type GitUpdateSource,
} from "../plugins/updates";
import type { GitPluginSource } from "../features/navigation/targets";
import { i18n } from "../features/localization/service";

// The native importer has one slot, shared by successive dialogs.
const importOperations = new WeakMap<object, Promise<void>>();
import type {
  PluginInstallOutcome,
  GitPluginInstallRequest,
  PluginInstallRequest,
} from "../plugins/installer";

const shortCommit = (commit: string) => commit.slice(0, 12);
const sourceLabel = (repository: string, path: string) =>
  path === "." ? repository : `${repository} · ${path}`;
const trimSlash = (value: string) => value.replace(/\/+$/, "");
const folderText = (path: string | undefined) =>
  !path || path === "." ? "" : path;
const requester = ({ id, name }: PluginInstallRequest["origin"]) =>
  name === id ? id : `${name} (${id})`;
const gitReferenceDescription = msg`Copy a plugin listing’s Ref into this field. Leave blank to scan the repository’s default branch.`;
// These exact refusal strings are produced by crates/plugin-manager/src/imports.rs.
const gitSizeRecoveryHints = new Map<string, MessageDescriptor>([
  [
    "Git output exceeds the import size limit",
    msg`Try another branch or tag. If the same output limit persists, ask the publisher for a ref or repository that Buzz can read.`,
  ],
  [
    "Repository exceeds the 256 MiB import limit",
    msg`Try another branch or tag with a smaller plugin source. If it still exceeds the limit, ask the publisher for a smaller plugin-focused repository.`,
  ],
  [
    "Repository has more than 20,000 files; enter the folder to import from",
    msg`Choose Back, enter the plugin folder in Folder, then try again.`,
  ],
  [
    "Repository exceeds the import entry limit",
    msg`Try another branch or tag with fewer repository entries. If it still exceeds the limit, ask the publisher for a plugin-focused repository.`,
  ],
  [
    "File exceeds its size limit",
    msg`Try another branch or tag with a smaller plugin file. If it still exceeds the limit, ask the publisher to provide a smaller file.`,
  ],
]);
const scopedFileCountRefusalSuffix =
  " has more than 20,000 files; choose a smaller folder";

type PluginImportError = { message: string; recoveryHint?: string };

function errorMessage(reason: unknown) {
  return reason instanceof Error ? reason.message : String(reason);
}

function gitSizeRecoveryHint(message: string) {
  const hintMessage = message.replace(
    / \(repository access rule .+, agent socket .+\)$/,
    "",
  );
  const exactHint = gitSizeRecoveryHints.get(hintMessage);
  if (exactHint) return i18n._(exactHint);
  if (
    hintMessage.length > scopedFileCountRefusalSuffix.length &&
    hintMessage.endsWith(scopedFileCountRefusalSuffix)
  ) {
    return i18n._(
      msg`Choose Back, enter a smaller folder path in Folder, then try again.`,
    );
  }
}

export function importLocation(
  preview: Pick<ImportPreview, "source" | "commit">,
  path: string | undefined,
) {
  if (!path || path === ".") return preview.source;
  if (preview.commit) return `${preview.source} · ${path}`;
  const windows = /^(?:[a-z]:\\|\\\\)/i.test(preview.source);
  const separator = windows ? "\\" : "/";
  const source = preview.source.replace(windows ? /\\+$/ : /\/+$/, "");
  return `${source}${separator}${path.replaceAll("/", separator)}`;
}

export function importRollbackWarning(
  candidate: { publisher?: string | null; revision: string } | undefined,
  existing: PluginInfo | undefined,
) {
  return candidate?.publisher && existing && !existing.hasSignature
    ? i18n._(
        msg`You cannot roll back to the unsigned revision after this update.`,
      )
    : candidate?.revision === existing?.revision &&
        existing?.rollbackBlockedReason
      ? `${existing.rollbackBlockedReason}.`
      : null;
}

export function PluginImport({
  initialGit,
  updateAction,
  requestSignal,
  initialUpdateAvailable = false,
  updateChecks,
  plugins,
  catalog,
  busy,
  authorizeGit,
  actionTarget,
  statusTarget,
  updateId,
  onClosed,
  onOpenInstalled,
  reviewRequested = false,
  onReviewHandled,
  returnFocus,
  request,
  onRequestSettled,
  onRequestClaimed,
  onRequestConfirmed,
  onRequestEnded,
  holdReview,
  queuedUpdate,
}: {
  initialGit?: GitPluginSource | undefined;
  updateAction?:
    | {
        source: GitUpdateSource;
        candidateRevision?: string;
        candidatePublisher?: string | null;
      }
    | undefined;
  requestSignal?: AbortSignal | undefined;
  initialUpdateAvailable?: boolean;
  updateChecks?: PluginUpdateChecks | undefined;
  plugins: PluginManager;
  catalog: Catalog;
  busy: boolean;
  actionTarget?: HTMLElement | null;
  statusTarget?: HTMLElement | null;
  updateId?: string;
  onClosed?: () => void;
  onOpenInstalled?: (id: string) => void;
  reviewRequested?: boolean;
  onReviewHandled?: () => void;
  returnFocus?: () => HTMLElement | null;
  /** A source to review, prefilled; the user still finds, reviews and confirms it. */
  request?: GitPluginInstallRequest | undefined;
  onRequestSettled?:
    | ((id: number, outcome: PluginInstallOutcome) => void)
    | undefined;
  onRequestClaimed?: ((id: number) => boolean) | undefined;
  onRequestConfirmed?: ((id: number) => () => void) | undefined;
  /** The review went away; a confirmed install still settles its own outcome. */
  onRequestEnded?: ((id: number) => void) | undefined;
  /** Marks a review dialog as open so a plugin request cannot open a second one. */
  holdReview?: (() => () => void) | undefined;
  queuedUpdate?:
    | {
        origin?: string | undefined;
        validate(): string | { message: string; transient: true } | undefined;
        confirmed(): (() => void) | undefined;
        settled(outcome: PluginInstallOutcome): void;
        ended(error?: string): void;
      }
    | undefined;
  /** Signs in to the selected community's Buzz git; null for other repositories. */
  authorizeGit?: (
    repository: string,
  ) => Promise<{ repository: string; token: string } | null>;
}) {
  const { t } = useLingui();
  const imports = plugins.imports;
  const [open, setOpen] = useState(!!initialGit);
  const [dragging, setDragging] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const checkAgain = useRef<HTMLButtonElement>(null);
  const currentPlugin = catalog.plugins.find(
    (item) => item.manifest.id === updateId,
  );
  const recordedSource = updateAction?.source ?? currentPlugin?.updateSource;
  // A URL install is pinned to one artifact; it updates through its recommendation.
  const savedSource =
    recordedSource && "url" in recordedSource ? undefined : recordedSource;
  const checks = useMemo(
    () => updateChecks ?? sharedPluginUpdateChecks(imports),
    [updateChecks, imports],
  );
  const checkSnapshot = useSyncExternalStore(checks.subscribe, checks.snapshot);
  const sourceCheck = pluginUpdateCheck(checkSnapshot, currentPlugin);
  const checkedRelease = sourceCheck?.release;
  const checking = !!sourceCheck?.checking;
  const checkError = sourceCheck?.error;
  const [repository, setRepository] = useState(
    initialGit?.repository ??
      (savedSource && "repository" in savedSource
        ? savedSource.repository
        : ""),
  );
  const [reference, setReference] = useState(
    initialGit?.reference ??
      (savedSource && "reference" in savedSource ? savedSource.reference : ""),
  );
  const [folder, setFolder] = useState("");
  // A link is newer than a plugin's request, so it replaces it rather than
  // inheriting the request's pinned commit and folder.
  const dropRequestForLink = useEffectEvent(() => {
    if (bound) releaseRequest("cancelled");
  });
  useEffect(() => {
    if (!initialGit || requestSignal?.aborted) return;
    dropRequestForLink();
    setRepository(initialGit.repository);
    setReference(initialGit.reference);
    setOpen(true);
  }, [initialGit, requestSignal]);
  // Snapshot at review entry: our own install catalog refresh must not turn a
  // new install into an update while its enable operation is still pending.
  const [existing, setExisting] = useState<PluginInfo>();
  const [loading, setLoading] = useState(false);
  const [abandonable, setAbandonable] = useState(false);
  const mounted = useRef(true);
  const [bound, setBound] = useState<GitPluginInstallRequest>();
  // A link pinned to a commit and folder names one immutable plugin, so like a plugin's
  // request it may update an imported plugin from the same source instead of being a duplicate.
  const pinnedLink =
    !bound &&
    !!initialGit?.commit &&
    initialGit.path !== undefined &&
    existing?.source === "external";
  const requested = (!!bound || pinnedLink) && !updateId;
  // Native saves the requested ref for later updates, so the review must show a change to it.
  const trackedReference =
    existing?.updateSource && "reference" in existing.updateSource
      ? existing.updateSource.reference
      : undefined;
  const requestedReference = requested
    ? (bound?.source.reference ?? initialGit?.reference)
    : undefined;
  const changesReference =
    trackedReference !== undefined &&
    requestedReference !== undefined &&
    requestedReference !== trackedReference;
  const [preview, setPreview] = useState<ImportPreview | null>(null);

  const [discarding, setDiscarding] = useState(false);
  const [selected, setSelected] = useState("");
  const [reviewing, setReviewing] = useState(false);
  const [showUnchanged, setShowUnchanged] = useState(false);
  const unchangedTrigger = useRef<HTMLButtonElement>(null);
  const unchangedBack = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    (showUnchanged ? unchangedBack.current : unchangedTrigger.current)?.focus();
  }, [showUnchanged]);
  const previewRegion = useRef<HTMLElement>(null);
  const [error, setError] = useState<PluginImportError | null>(null);
  const browse = useRef<HTMLButtonElement>(null);
  const errorBack = useRef<HTMLButtonElement>(null);
  const previewBack = useRef<HTMLButtonElement>(null);
  const sourceTrigger = useRef<HTMLElement | null>(null);
  const installButton = useRef<HTMLButtonElement>(null);
  const errorReturnsToBack = useRef(false);
  useLayoutEffect(() => {
    if (!open || loading || discarding) return;
    if (preview) {
      const checked = !reviewing
        ? previewRegion.current?.querySelector<HTMLElement>(
            '[role="radio"][aria-checked="true"], input[type="radio"]:checked',
          )
        : null;
      (
        checked ?? (updateId ? installButton.current : previewBack.current)
      )?.focus();
    } else if (sourceTrigger.current) {
      if (
        sourceTrigger.current === document.body ||
        !sourceTrigger.current.isConnected
      )
        browse.current?.focus();
      else sourceTrigger.current.focus();
      sourceTrigger.current = null;
    }
  }, [open, preview, loading, discarding, reviewing, updateId]);
  const errorTrigger = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (busy || loading || discarding) return;
    if (error) errorBack.current?.focus();
    else if (errorTrigger.current) {
      if (errorTrigger.current === document.body) browse.current?.focus();
      else if (errorTrigger.current.isConnected) errorTrigger.current.focus();
      else if (errorReturnsToBack.current) previewBack.current?.focus();
      else (installButton.current ?? previewBack.current)?.focus();
      errorTrigger.current = null;
    }
  }, [error, busy, loading, discarding]);
  // Pending operations disable their control, so callers capture the return
  // target before starting rather than reading focus when the failure arrives.
  function showError(
    reason: unknown,
    returnTo: Element | null,
    transient = false,
    fromGit = false,
  ) {
    if (!error) {
      errorTrigger.current = returnTo as HTMLElement | null;
      errorReturnsToBack.current = returnTo === previewBack.current;
    }
    if (!transient) rememberQueuedUpdateFailure(String(reason));
    recordError(reason, fromGit);
  }
  function recordError(reason: unknown, fromGit = false) {
    const message = String(reason);
    const recoveryHint = fromGit
      ? gitSizeRecoveryHint(errorMessage(reason))
      : undefined;
    setError(recoveryHint ? { message, recoveryHint } : { message });
  }
  const [enableOnInstall, setEnableOnInstall] = useState(true);
  const lifetime = useRef({ active: true, token: "", installing: false });
  const pending = useRef(false);
  const lastClaimed = useRef(0);
  const boundId = useRef<number>(undefined);
  const settleRequest = useRef(onRequestSettled);
  const endRequest = useRef(onRequestEnded);
  const queuedUpdateRef = useRef(queuedUpdate);
  const queuedUpdateEnded = useRef(false);
  const hadQueuedUpdate = useRef(false);
  const lastQueuedUpdateFailure = useRef<string | undefined>(undefined);
  const queuedUpdateError = useRef<string | undefined>(undefined);
  useEffect(() => {
    settleRequest.current = onRequestSettled;
    endRequest.current = onRequestEnded;
    queuedUpdateRef.current = queuedUpdate;
    if (queuedUpdate && !hadQueuedUpdate.current)
      queuedUpdateEnded.current = false;
    hadQueuedUpdate.current = !!queuedUpdate;
  });
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      queueMicrotask(() => {
        const id = boundId.current;
        if (mounted.current) return;
        if (id !== undefined) {
          if (endRequest.current) endRequest.current(id);
          else settleRequest.current?.(id, "cancelled");
        } else if (
          !lifetime.current.installing &&
          queuedUpdateRef.current &&
          !queuedUpdateEnded.current
        ) {
          queuedUpdateEnded.current = true;
          queuedUpdateRef.current.ended(
            lastQueuedUpdateFailure.current ?? queuedUpdateError.current,
          );
        }
      });
    };
  }, []);
  useEffect(() => {
    if (!open || !holdReview) return;
    return holdReview();
  }, [open, holdReview]);
  const claimRequest = useEffectEvent((next: GitPluginInstallRequest) => {
    // The store refuses a confirmed request first: its install, perhaps in a
    // replaced importer, still reports the outcome.
    if (onRequestClaimed && !onRequestClaimed(next.id)) return;
    if (open || loading || discarding || preview || pending.current) {
      onRequestSettled?.(next.id, "unavailable");
      return;
    }
    boundId.current = next.id;
    setBound(next);
    setRepository(next.source.repository);
    setReference(next.source.reference);
    setOpen(true);
  });
  useEffect(() => {
    if (updateId || !request || request.id <= lastClaimed.current) return;
    lastClaimed.current = request.id;
    claimRequest(request);
  }, [request, updateId]);
  function releaseRequest(outcome: PluginInstallOutcome) {
    if (!bound) return;
    onRequestSettled?.(bound.id, outcome);
    boundId.current = undefined;
    setBound(undefined);
    setRepository("");
    setReference("");
  }
  function rememberQueuedUpdateFailure(failure: string) {
    if (!updateAction || !queuedUpdate) return;
    lastQueuedUpdateFailure.current = failure;
  }
  function settleQueuedUpdate(outcome: PluginInstallOutcome) {
    if (!queuedUpdate || queuedUpdateEnded.current) return;
    queuedUpdateEnded.current = true;
    queuedUpdate.settled(outcome);
  }
  useEffect(() => {
    const current = { active: true, token: "", installing: false };
    lifetime.current = current;
    return () => {
      current.active = false;
      if (current.token && !current.installing)
        void imports?.discard(current.token).catch(() => {});
    };
  }, [imports]);

  const candidate = preview?.candidates.find((p) => p.path === selected);
  const updating = !!existing;
  const installedSource = existing?.updateSource;
  const conflictName = existing?.manifest.name ?? "";
  const conflictExistingSource =
    installedSource && "repository" in installedSource
      ? sourceLabel(installedSource.repository, installedSource.path)
      : installedSource && "url" in installedSource
        ? installedSource.url
        : installedSource
          ? sourceLabel(installedSource.root, installedSource.path)
          : t`an unknown source`;
  const conflict =
    requested &&
    existing?.source === "external" &&
    candidate &&
    preview &&
    !(
      installedSource &&
      "repository" in installedSource &&
      trimSlash(installedSource.repository) === trimSlash(preview.source) &&
      installedSource.path === candidate.path
    )
      ? t`${conflictName} is already installed from ${conflictExistingSource}; remove it first to install it from ${sourceLabel(preview.source, candidate.path)}.`
      : null;
  const constraint =
    updateAction?.source ?? (bound ? bound.source : initialGit);
  const linkConstrained = !bound && !!(constraint?.commit || constraint?.path);
  const pinned = bound
    ? requested
      ? bound.source.commit
      : undefined
    : constraint?.commit;
  const pinError =
    pinned && preview && preview.commit?.toLowerCase() !== pinned
      ? t`This repository is not at the commit that was requested. Nothing was installed.`
      : null;
  const candidateDriftError = (
    reviewedCandidate = candidate,
  ): string | null => {
    if (!updateAction || !reviewedCandidate) return null;
    if (
      updateAction.candidateRevision !== undefined &&
      reviewedCandidate.revision !== updateAction.candidateRevision
    )
      return t`The update candidate changed after it was checked. Check for updates again before reviewing it.`;
    if (
      updateAction.candidatePublisher !== undefined &&
      (reviewedCandidate.publisher ?? null) !== updateAction.candidatePublisher
    )
      return t`The update publisher changed after it was checked. Check for updates again before reviewing it.`;
    return null;
  };
  const updateError = pinError ?? candidateDriftError();
  queuedUpdateError.current = updateError ?? undefined;
  const duplicate = updating && !updateId && (!requested || !!conflict);
  const updateTarget = updateId
    ? currentPlugin
    : requested && !conflict
      ? existing
      : undefined;
  const upToDate =
    !conflict &&
    !pinError &&
    !changesReference &&
    // An identical package can still establish a missing source. Native keeps
    // its enabled state and existing rollback target for the same revision.
    !(updateId && !savedSource) &&
    !!existing &&
    samePluginRelease(candidate, updateId ? currentPlugin : existing);
  const updateAvailable =
    !error &&
    !(checkError && !preview) &&
    (preview
      ? !upToDate
      : checkedRelease !== undefined
        ? !samePluginRelease(checkedRelease, currentPlugin)
        : initialUpdateAvailable);
  useEffect(() => {
    if (!reviewRequested || loading) return;
    if (error) {
      onReviewHandled?.();
      return;
    }
    if (!preview || (updateAction && !candidate)) return;
    setOpen(true);
    onReviewHandled?.();
  }, [
    reviewRequested,
    loading,
    preview,
    error,
    updateAction,
    candidate,
    onReviewHandled,
  ]);

  const startRequestedReview = useEffectEvent(() => {
    if (!savedSource) {
      setOpen(true);
      onReviewHandled?.();
      return;
    }
    if (!preview && !pending.current && !error) prepareReview();
  });
  useEffect(() => {
    if (!reviewRequested || busy) return;
    const current = lifetime.current;
    queueMicrotask(() => {
      if (current.active) startRequestedReview();
    });
  }, [reviewRequested, busy]);

  const linkedRequest = useRef<AbortSignal | GitPluginSource>(undefined);
  const startLinkedGit = useEffectEvent(() => {
    if (!initialGit || requestSignal?.aborted || !imports || busy) return;
    const request = requestSignal ?? initialGit;
    if (linkedRequest.current === request) return;
    linkedRequest.current = request;
    void loadGit(initialGit.repository, initialGit.reference, true);
  });
  useEffect(() => {
    if (!initialGit || requestSignal?.aborted || !imports || busy) return;
    const current = lifetime.current;
    queueMicrotask(() => {
      if (current.active) startLinkedGit();
    });
  }, [initialGit, requestSignal, imports, busy]);

  // A request retired by its requester while Find or an install is in flight is
  // released once that settles; until then it can't be confirmed. Release is
  // attempted once per request: if discard fails, the error stays up and
  // closing the dialog retries.
  const retired = !!bound && request?.id !== bound.id;
  const releaseAttempted = useRef<number>(undefined);
  const releaseExternally = useEffectEvent(() => {
    if (!bound || pending.current || releaseAttempted.current === bound.id)
      return;
    releaseAttempted.current = bound.id;
    void close();
  });
  useEffect(() => {
    if (retired && !busy && !loading && !discarding) releaseExternally();
  }, [retired, busy, loading, discarding]);

  const blocked = busy || loading || discarding;
  const canAbandonPreview =
    abandonable &&
    loading &&
    !busy &&
    !discarding &&
    !lifetime.current.installing;

  async function load(
    operation: () => Promise<ImportPreview | null>,
    linked = false,
    fromGit = false,
  ) {
    if (!imports || pending.current || blocked) return;
    const observe =
      currentPlugin && savedSource
        ? checks.observe(currentPlugin, updateAction?.source)
        : undefined;
    const returnTo = document.activeElement as HTMLElement | null;
    sourceTrigger.current = returnTo;
    pending.current = true;
    const current = lifetime.current;
    setLoading(true);
    setAbandonable(linked);
    if (!savedSource) setError(null);
    setPreview(null);
    setShowUnchanged(false);
    setEnableOnInstall(true);
    const previous = importOperations.get(imports);
    const acquisition = (async () => {
      if (previous) await previous;
      if (!current.active) return null;
      const result = await operation();
      if (!current.active && result) {
        await imports?.discard(result.token);
        return null;
      }
      return result;
    })();
    importOperations.set(
      imports,
      acquisition.then(
        () => {},
        () => {},
      ),
    );
    try {
      const result = await acquisition;
      if (!result && updateId && savedSource)
        throw new Error(t`No update source found. Try again.`);
      const next =
        result && updateId
          ? {
              ...result,
              warnings: savedSource
                ? result.warnings.filter((warning) =>
                    warning.startsWith(
                      savedSource.path === "."
                        ? "Selected folder:"
                        : `${savedSource.path}:`,
                    ),
                  )
                : result.warnings,
              candidates: result.candidates.filter(
                (item) =>
                  item.manifest.id === updateId &&
                  (!savedSource || item.path === savedSource.path),
              ),
            }
          : result;
      if (!current.active) {
        if (next) await imports?.discard(next.token);
        return;
      }
      current.token = next?.token ?? "";
      if (next && updateId) {
        if (!next.candidates.length) {
          await imports?.discard(next.token);
          current.token = "";
          const prefix =
            savedSource?.path === "."
              ? "Selected folder:"
              : `${savedSource?.path}:`;
          const warning = next.warnings.find((warning) =>
            warning.startsWith(prefix),
          );
          const failure =
            warning ??
            (savedSource
              ? t`The saved folder or repository no longer contains this plugin at its installed path.`
              : t`This source does not contain the installed plugin. Choose a source with the same plugin ID.`);
          rememberQueuedUpdateFailure(failure);
          throw new Error(failure);
        }
      }
      if (next?.candidates.length === 1 && next.candidates[0])
        observe?.(next.candidates[0], null, next.candidates[0]);
      lastQueuedUpdateFailure.current = undefined;
      setError(null);
      setPreview(next);
      setReviewing(next?.candidates.length === 1);
      setExisting(
        next?.candidates.length === 1
          ? catalog.plugins.find(
              (item) => item.manifest.id === next.candidates[0]?.manifest.id,
            )
          : undefined,
      );
      setSelected(
        next?.candidates.length === 1 ? (next.candidates[0]?.path ?? "") : "",
      );
    } catch (reason) {
      if (current.active) {
        observe?.(undefined, String(reason));
        showError(reason, returnTo, false, fromGit);
      }
    } finally {
      pending.current = false;
      if (current.active) {
        setLoading(false);
      }
    }
  }
  async function loadGit(
    repository: string,
    reference: string,
    linked = false,
  ) {
    if (!imports) return;
    const { commit, path } = (linked ? initialGit : constraint) ?? {};
    const scope = gitScope(
      commit,
      path ?? (folder.trim().replace(/\/+$/, "") || undefined),
    );
    await load(
      async () => {
        const signed = await authorizeGit?.(repository);
        const result = signed
          ? await imports.git(
              signed.repository,
              reference,
              signed.token,
              ...scope,
            )
          : scope.length
            ? await imports.git(repository, reference, undefined, ...scope)
            : await imports.git(repository, reference);
        return requestedFolder(result, path);
      },
      linked,
      true,
    );
  }
  async function requestedFolder(
    result: ImportPreview | null,
    path: string | undefined,
  ) {
    if (!result || path === undefined) return result;
    const candidates = result.candidates.filter((item) => item.path === path);
    if (candidates.length) return { ...result, candidates };
    await imports?.discard(result.token).catch(() => {});
    const failure = t`This repository has no plugin at ${path}. Nothing was installed.`;
    rememberQueuedUpdateFailure(failure);
    throw new Error(failure);
  }
  async function dismiss() {
    if (blocked || pending.current || !preview) return;
    pending.current = true;
    setDiscarding(true);
    try {
      await imports?.discard(preview.token);
      lifetime.current.token = "";
      setPreview(null);
      setShowUnchanged(false);
    } catch (reason) {
      showError(reason, previewBack.current);
    } finally {
      pending.current = false;
      setDiscarding(false);
    }
  }
  async function close() {
    if (canAbandonPreview) {
      lifetime.current.active = false;
      setOpen(false);
      onClosed?.();
      return true;
    }
    if (blocked || pending.current) return false;
    const current = lifetime.current;
    const returnTo = document.activeElement;
    pending.current = true;
    setDiscarding(true);
    try {
      if (lifetime.current.token)
        await imports?.discard(lifetime.current.token);
      current.token = "";
      if (!current.active) {
        onClosed?.();
        return false;
      }
      setPreview(null);
      errorTrigger.current = null;
      setError(null);
      setDragging(false);
      setShowUnchanged(false);
      releaseRequest("cancelled");
      setOpen(false);
      onClosed?.();
      return true;
    } catch (reason) {
      if (current.active) showError(reason, returnTo);
      return false;
    } finally {
      pending.current = false;
      if (current.active) setDiscarding(false);
    }
  }
  const rollbackWarning = importRollbackWarning(candidate, existing);
  function prepareReview() {
    if (!imports) return;
    setOpen(true);
    if (savedSource && "root" in savedSource && updateId) {
      void load(() => imports.previewFolder(updateId));
      return;
    }
    checkSavedSource(false);
  }
  function checkSavedSource(checkOnly = true) {
    const source = savedSource;
    if (!imports || !source) return;
    if (checkOnly) {
      if (currentPlugin) void checks.check(currentPlugin, authorizeGit);
      return;
    }
    if (!("repository" in source)) return;
    const acquire = async () => {
      if (lifetime.current.token) {
        await imports.discard(lifetime.current.token);
        lifetime.current.token = "";
      }
      const signed = await authorizeGit?.(source.repository);
      return imports.git(
        signed?.repository ?? source.repository,
        source.reference,
        signed?.token,
        ...gitScope(updateAction?.source.commit, source.path),
      );
    };
    void load(acquire, !!updateAction, true);
  }
  async function installCandidate() {
    if (
      !imports ||
      !preview ||
      !candidate ||
      blocked ||
      retired ||
      pending.current ||
      pinError
    )
      return;
    lastQueuedUpdateFailure.current = undefined;
    if (requested && existing) {
      const snapshot = plugins.snapshot();
      const live =
        snapshot.configuration.status === "ready"
          ? snapshot.configuration.catalog.plugins.find(
              (item) => item.manifest.id === existing.manifest.id,
            )
          : undefined;
      if (
        live?.revision !== existing.revision ||
        live.enabled !== existing.enabled ||
        JSON.stringify(live.updateSource) !==
          JSON.stringify(existing.updateSource)
      ) {
        const message = t`The installed plugin changed. Close this review and check again.`;
        showError(message, installButton.current);
        return;
      }
    }
    if (updateAction && updateId) {
      const source = pluginUpdateSource(plugins, updateId);
      if (
        !source ||
        updateSourceKey(source) !== updateSourceKey(updateAction.source)
      ) {
        const message = t`The plugin source changed. Close this review and check again.`;
        showError(message, installButton.current);
        return;
      }
    }
    const candidateError = candidateDriftError(candidate);
    if (candidateError) {
      showError(candidateError, installButton.current);
      return;
    }
    const validationError = queuedUpdate?.validate();
    if (validationError) {
      showError(
        typeof validationError === "string"
          ? validationError
          : validationError.message,
        installButton.current,
        typeof validationError !== "string" && validationError.transient,
      );
      return;
    }
    const requestId = bound?.id;
    const unconfirmQueue = queuedUpdate?.confirmed();
    if (queuedUpdate && !unconfirmQueue) {
      const message = t`This update review is no longer active. Check for updates again before reviewing it.`;
      showError(message, installButton.current);
      return;
    }
    const current = lifetime.current;
    current.installing = true;
    let release!: () => void;
    const settled = new Promise<void>((resolve) => {
      release = resolve;
    });
    importOperations.set(imports, settled);
    pending.current = true;
    setLoading(true);
    setError(null);
    const unconfirmRequest =
      requestId === undefined ? undefined : onRequestConfirmed?.(requestId);
    try {
      const success = await plugins.installImport(
        preview.token,
        candidate.path,
      );
      if (!success) {
        const failure =
          plugins.snapshot().error ??
          t`Plugin installation wasn’t confirmed. Check the preview and try again.`;
        lastQueuedUpdateFailure.current = failure;
        if (current.active) showError(failure, installButton.current);
        return;
      }
      // Native keeps the prepared preview after install.
      current.token = "";
      await imports.discard(preview.token).catch(() => {});
      if (!existing && enableOnInstall)
        await plugins.change("enable", candidate.manifest.id);
      if (!current.active) {
        if (requestId !== undefined)
          settleRequest.current?.(
            requestId,
            existing ? "updated" : "installed",
          );
        else settleQueuedUpdate(existing ? "updated" : "installed");
        onClosed?.();
        return;
      }
      if (!updateId) setPreview(null);
      else if (existing)
        setExisting({
          ...existing,
          revision: candidate.revision,
        });
      releaseRequest(existing ? "updated" : "installed");
      if (requestId === undefined)
        settleQueuedUpdate(existing ? "updated" : "installed");
      setOpen(false);
      onClosed?.();
    } catch (reason) {
      const failure = reason instanceof Error ? reason.message : String(reason);
      lastQueuedUpdateFailure.current = failure;
      if (current.active) showError(failure, installButton.current);
    } finally {
      unconfirmRequest?.();
      unconfirmQueue?.();
      current.installing = false;
      if (
        !current.active &&
        queuedUpdateRef.current &&
        !queuedUpdateEnded.current
      ) {
        queuedUpdateEnded.current = true;
        queuedUpdateRef.current.ended(
          lastQueuedUpdateFailure.current ?? queuedUpdateError.current,
        );
      }
      if (!current.active && current.token) {
        await imports.discard(current.token).catch(() => {});
        current.token = "";
      }
      release();
      pending.current = false;
      if (current.active) setLoading(false);
    }
  }
  if (!imports) return null;
  const fallbackPluginName = t`plugin`;
  const updatingName = currentPlugin?.manifest.name ?? fallbackPluginName;
  const existingName = existing?.manifest.name ?? "";
  const reviewName = candidate?.manifest.name ?? t`Unknown`;
  const unsigned = t`Unsigned`;
  const newPublisher = candidate?.publisher ?? unsigned;
  const previousPublisher = existing?.publisher ?? unsigned;
  const followReference = requestedReference || t`the repository default`;
  const previousFollowReference = trackedReference || t`the repository default`;
  const boundOriginText = bound ? requester(bound.origin) : "";
  const skippedCount = preview?.warnings.length ?? 0;
  const previewCommitText = preview?.commit ? shortCommit(preview.commit) : "";
  const savedReferenceLabel =
    savedSource && "repository" in savedSource
      ? savedSource.reference || t`Repository default`
      : "";
  const addButton = (
    <Button
      ref={trigger}
      size="sm"
      aria-label={updateId ? t`Update ${updatingName}` : undefined}
      disabled={blocked}
      loading={discarding && !open}
      onClick={async () => {
        if (blocked || pending.current) return;
        pending.current = true;
        setDiscarding(true);
        try {
          setOpen(true);
        } catch (reason) {
          showError(reason, trigger.current);
          setOpen(true);
        } finally {
          pending.current = false;
          setDiscarding(false);
        }
      }}
    >
      {updateId ? t`Update` : t`Add`}
    </Button>
  );
  const updateActions = (
    <>
      {!savedSource && !preview && !updateAvailable && addButton}
      {savedSource && (
        <Button
          ref={checkAgain}
          variant="subtle"
          size="sm"
          disabled={blocked || checking}
          focusableWhenDisabled
          onClick={() => checkSavedSource()}
        >
          {t`Check for updates`}
        </Button>
      )}
      {updateAvailable && (
        <Button
          ref={trigger}
          variant="prominent"
          size="sm"
          disabled={blocked}
          onClick={() => {
            prepareReview();
          }}
        >
          {t`Update`}
        </Button>
      )}
    </>
  );
  return (
    <>
      {!updateId &&
        (actionTarget ? createPortal(addButton, actionTarget) : addButton)}
      {updateId && !updateAction && (
        <section aria-label={t`Plugin updates`} className="text-body-sm">
          <h3 className={`${styles.sourceHeading} text-caption`}>
            {savedSource && "repository" in savedSource
              ? t`Source repository`
              : t`Source folder`}
          </h3>
          {savedSource ? (
            <code className={styles.sourcePath}>
              {"root" in savedSource
                ? importLocation(
                    { source: savedSource.root, commit: null },
                    savedSource.path,
                  )
                : `${savedSource.repository} · ${savedReferenceLabel} · ${savedSource.path}`}
            </code>
          ) : (
            <p className="m-0 text-muted">
              {t`No saved source. Choose a folder or repository to update this plugin.`}
            </p>
          )}
          <LoadingRegion
            pending={checking || (loading && !open)}
            label={t`Checking for updates…`}
          >
            {null}
          </LoadingRegion>
          {(error || checkError) && !open ? (
            <p role="alert">
              {savedSource && "repository" in savedSource
                ? t`repository unavailable. ${error?.message ?? checkError}`
                : t`folder unavailable. ${error?.message ?? checkError}`}
            </p>
          ) : null}
          {(preview || checkedRelease !== undefined) &&
          !open &&
          !error &&
          !checkError &&
          !updateAvailable ? (
            statusTarget ? (
              createPortal(
                <span role="status">{t`Up to date`}</span>,
                statusTarget,
              )
            ) : (
              <p role="status">{t`Up to date`}</p>
            )
          ) : null}
          {actionTarget
            ? createPortal(updateActions, actionTarget)
            : updateActions}
        </section>
      )}
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!next) void close();
        }}
        title={
          showUnchanged ? (
            t`Unchanged declarations`
          ) : error || !preview ? (
            updateId ? (
              t`Update plugin`
            ) : (
              t`Add a plugin`
            )
          ) : reviewing ? (
            duplicate ? (
              t`Already installed`
            ) : existing ? (
              t`Update ${existingName}`
            ) : (
              <>
                {t`Review `}
                <strong>
                  {reviewName} {t`Plugin`}
                </strong>{" "}
                {t`access`}
              </>
            )
          ) : preview.candidates.length ? (
            t`Choose a plugin`
          ) : (
            t`No plugins found`
          )
        }
        description={
          updateAction
            ? t`Save unfinished forms and stop active plugin workers before you update. Updating an enabled plugin reloads it immediately.`
            : error || showUnchanged
              ? undefined
              : preview
                ? reviewing
                  ? updating
                    ? undefined
                    : t`Only install code you trust.`
                  : preview.candidates.length
                    ? t`Select a plugin to review before installing.`
                    : t`Try another folder or repository.`
                : t`Load built plugins containing manifest.json and plugin.js. Buzz doesn’t build source code or run install scripts.`
        }
        size={error || (reviewing && updating) ? "compact" : "wide"}
        footerGap={reviewing && updating ? "compact" : "default"}
        leadingActions={
          !error &&
          !showUnchanged &&
          reviewing &&
          candidate &&
          updateTarget?.source === "external" &&
          !updateTarget.enabled ? (
            <p className="m-0 text-body-sm text-muted">
              {t`This plugin will stay disabled.`}
            </p>
          ) : reviewing &&
            candidate &&
            !updateId &&
            (!existing || loading) &&
            !error ? (
            <Switch
              label={t`Enable plugin`}
              checked={enableOnInstall}
              disabled={blocked}
              onCheckedChange={setEnableOnInstall}
            />
          ) : undefined
        }
        actions={
          error ? (
            <Button
              ref={errorBack}
              type="button"
              disabled={busy || discarding}
              loading={loading}
              onClick={() => {
                if (!preview && savedSource) prepareReview();
                else setError(null);
              }}
            >
              {!preview && savedSource ? t`Try again` : t`Back`}
            </Button>
          ) : showUnchanged ? (
            <Button ref={unchangedBack} onClick={() => setShowUnchanged(false)}>
              {t`Back`}
            </Button>
          ) : preview ? (
            <>
              {!(reviewing && updating) && (
                <Button
                  ref={previewBack}
                  type="button"
                  disabled={blocked}
                  onClick={() => {
                    if (
                      reviewing &&
                      preview.candidates.length > 1 &&
                      !(savedSource && "root" in savedSource)
                    ) {
                      setReviewing(false);
                    } else void dismiss();
                  }}
                >
                  {t`Back`}
                </Button>
              )}
              {reviewing && duplicate && onOpenInstalled && (
                <Button
                  variant="prominent"
                  disabled={blocked}
                  onClick={async () => {
                    const id = existing.manifest.id;
                    if (await close()) onOpenInstalled(id);
                  }}
                >
                  {t`Open in Buzz`}
                </Button>
              )}
              {reviewing && (duplicate ? !onOpenInstalled : upToDate) && (
                <Button disabled={blocked} onClick={() => void close()}>
                  {t`Done`}
                </Button>
              )}
              {!reviewing && preview.candidates.length > 1 && (
                <Button
                  variant="prominent"
                  type="button"
                  disabled={blocked || !candidate}
                  onClick={() => {
                    if (currentPlugin && savedSource && candidate)
                      checks.observe(currentPlugin, updateAction?.source)(
                        candidate,
                        null,
                        candidate,
                      );
                    setExisting(
                      catalog.plugins.find(
                        (item) => item.manifest.id === candidate?.manifest.id,
                      ),
                    );
                    setReviewing(true);
                  }}
                >
                  {t`Continue`}
                </Button>
              )}
              {reviewing &&
                candidate &&
                !upToDate &&
                !conflict &&
                !updateError &&
                (!existing || !!updateId || requested) && (
                  <Button
                    ref={installButton}
                    variant="prominent"
                    type="button"
                    disabled={
                      blocked || retired || existing?.source === "bundled"
                    }
                    onClick={() => void installCandidate()}
                  >
                    {updating ? t`Update` : t`Install plugin`}
                  </Button>
                )}
            </>
          ) : undefined
        }
        onEscape={() => {
          if (!showUnchanged) return false;
          setShowUnchanged(false);
          return true;
        }}
        dismissOnOutsideClick
        preventClose={blocked && !canAbandonPreview}
        finalFocus={() =>
          returnFocus?.() ?? trigger.current ?? checkAgain.current
        }
      >
        {error && (
          <p role="alert" className="error break-words">
            <span>{error.message}</span>
            {error.recoveryHint &&
              !bound &&
              !linkConstrained &&
              !savedSource && (
                <>
                  <br />
                  <span>{error.recoveryHint}</span>
                </>
              )}
          </p>
        )}
        {showUnchanged && candidate && (
          <PluginAccessReview
            manifest={candidate.manifest}
            previousManifest={existing?.manifest}
            unchangedOnly
          />
        )}
        <div hidden={!!error || showUnchanged}>
          <div hidden={!!preview || (!!updateId && !!savedSource)}>
            {(!updateId || !savedSource) && (
              <div className={styles.columns}>
                {!bound && (
                  <section
                    aria-label={t`Add from folder`}
                    className={styles.folder}
                    data-dragging={dragging || undefined}
                    onDragOver={(event) => {
                      if (!event.dataTransfer.types.includes("Files")) return;
                      event.preventDefault();
                      event.stopPropagation();
                      event.dataTransfer.dropEffect = blocked ? "none" : "copy";
                      setDragging(!blocked);
                    }}
                    onDragLeave={() => setDragging(false)}
                    onDrop={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      setDragging(false);
                      const items = Array.from(event.dataTransfer.items);
                      const entry =
                        items.length === 1
                          ? items[0]?.webkitGetAsEntry?.()
                          : null;
                      const current = lifetime.current;
                      void load(async () => {
                        if (!entry?.isDirectory)
                          throw new Error(
                            t`Drop one folder, or choose Browse.`,
                          );
                        const upload = await readPluginFolder(entry);
                        if (!current.active) return null;
                        const next = await imports.files(
                          upload.source,
                          upload.files,
                        );
                        return next
                          ? {
                              ...next,
                              warnings: [...upload.warnings, ...next.warnings],
                            }
                          : null;
                      });
                    }}
                  >
                    <FolderOpenIcon size={32} aria-hidden="true" />
                    <p className="m-0 text-body-sm">{t`Drop a plugin folder here`}</p>
                    <Button
                      size="sm"
                      ref={browse}
                      aria-label={t`Browse plugin folder`}
                      disabled={blocked}
                      onClick={() => void load(() => imports.folder())}
                    >
                      {t`Browse`}
                    </Button>
                  </section>
                )}
                <form
                  aria-label={t`Add from Git`}
                  className={styles.git}
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (repository.trim()) void loadGit(repository, reference);
                  }}
                >
                  <SettingsGroup layout="form">
                    <Field label={t`Git or GitHub repository`}>
                      <Input
                        required
                        value={repository}
                        disabled={blocked}
                        readOnly={!!bound || linkConstrained}
                        placeholder="https://github.com/owner/repository"
                        onChange={(event) => setRepository(event.target.value)}
                      />
                    </Field>
                    <Field
                      label={t`Branch or tag (optional)`}
                      description={
                        !bound && !linkConstrained
                          ? i18n._(gitReferenceDescription)
                          : undefined
                      }
                    >
                      <Input
                        value={reference}
                        disabled={blocked}
                        readOnly={!!bound || linkConstrained}
                        placeholder={t`Repository default`}
                        onChange={(event) => setReference(event.target.value)}
                      />
                    </Field>
                    <Field label={t`Folder (optional)`}>
                      <Input
                        value={
                          bound || linkConstrained
                            ? folderText(constraint?.path)
                            : folder
                        }
                        disabled={blocked}
                        readOnly={!!bound || linkConstrained}
                        placeholder={t`Whole repository`}
                        onChange={(event) => setFolder(event.target.value)}
                      />
                    </Field>
                    {(bound || linkConstrained) && (
                      <p className="m-0 break-all text-caption text-muted">
                        {bound
                          ? t`Opened from ${boundOriginText}. `
                          : t`Opened from a link. `}
                        {constraint?.commit
                          ? constraint.reference
                            ? t`Pinned to commit ${shortCommit(constraint.commit)} on ${constraint.reference}. Nothing is installed unless that commit is verified to be on it. `
                            : t`Pinned to commit ${shortCommit(constraint.commit)} on the repository default branch. Nothing is installed unless that commit is verified to be on it. `
                          : ""}
                        {constraint?.path && constraint.path !== "."
                          ? t`Plugin folder: ${constraint.path}. Only this folder is read. `
                          : ""}
                        {bound
                          ? t`Review the source, then choose Find to read it. Nothing is installed until you confirm.`
                          : t`Nothing is installed until you confirm.`}
                      </p>
                    )}
                    <p className="m-0 text-caption text-muted">
                      {t`HTTPS or SSH; GitHub owner/repository also works. SSH uses your agent and known hosts. Password prompts and credential helpers are not used. Buzz git repositories in this community sign in with your account.`}
                    </p>
                    <div className="justify-self-start">
                      <Button
                        type="submit"
                        size="sm"
                        aria-label={t`Find plugins`}
                        disabled={blocked || !repository.trim()}
                      >
                        {t`Find`}
                      </Button>
                    </div>
                  </SettingsGroup>
                </form>
              </div>
            )}
          </div>
          {loading && !preview && (
            <p role="status">
              Reading plugin folders… Git imports may take up to a minute.
            </p>
          )}
          {loading && preview && (
            <p role="status">
              {updating ? t`Updating plugin…` : t`Installing plugin…`}
            </p>
          )}
          {preview && (
            <section ref={previewRegion} aria-label={t`Plugin import preview`}>
              <div className="flex flex-col gap-4">
                {!reviewing &&
                  (preview.candidates.length === 0 || preview.commit) && (
                    <div className="min-w-0 text-body-sm">
                      {preview.candidates.length === 0 && (
                        <p className="m-0 break-all text-caption text-muted">
                          {t`Source: `}
                          <code className={styles.sourcePath}>
                            {preview.source}
                          </code>
                        </p>
                      )}
                      {preview.commit && (
                        <p className="m-0 break-all text-caption text-muted">
                          {t`Commit: `}
                          {preview.commit}
                        </p>
                      )}
                    </div>
                  )}
                {preview.candidates.length === 0 ? (
                  <p className="m-0">
                    {t`No built plugins found. Build the plugin first, then choose its output folder, or use a repository that includes built artifacts.`}
                  </p>
                ) : !reviewing && preview.candidates.length > 1 ? (
                  <Field label={t`Choose a plugin`} labelVisibility="hidden">
                    <RadioGroup
                      name="plugin-folder"
                      aria-label={t`Choose a plugin`}
                      value={selected}
                      disabled={busy}
                      onValueChange={(value) => {
                        setSelected(value);
                      }}
                    >
                      {preview.candidates.map((item) => (
                        <Radio
                          key={item.path}
                          value={item.path}
                          variant="card"
                          label={item.manifest.name}
                          description={
                            <span className="block break-all text-caption text-muted">
                              <code className={styles.sourcePath}>
                                {importLocation(preview, item.path)}
                              </code>{" "}
                              · {item.manifest.id}
                            </span>
                          }
                        />
                      ))}
                    </RadioGroup>
                  </Field>
                ) : null}
                {preview.warnings.length > 0 &&
                  (!reviewing || preview.candidates.length === 1) && (
                    <section
                      aria-label={t`Skipped folders`}
                      className="text-body-sm"
                    >
                      <p className="m-0 text-label">
                        {t`Folders skipped (${skippedCount})`}
                      </p>
                      <p className="mb-0 mt-1 text-muted">
                        {t`These folders couldn’t be loaded as plugins. Other listed plugins can still be installed.`}
                      </p>
                      <ul className="mb-0 mt-2 list-disc space-y-1 break-words pl-4">
                        {preview.warnings.map((warning) => (
                          <li key={warning}>{warning}</li>
                        ))}
                      </ul>
                    </section>
                  )}
                {reviewing &&
                  candidate &&
                  existing &&
                  (candidate.publisher ?? null) !==
                    (existing.publisher ?? null) && (
                    <p className="m-0 break-all text-body-sm">
                      {t`Publisher: ${newPublisher}. Previous publisher: ${previousPublisher}.`}
                    </p>
                  )}
                {reviewing && candidate && updateTarget && changesReference && (
                  <p className="m-0 break-all text-body-sm">
                    {t`Future updates will follow ${followReference} instead of ${previousFollowReference}.`}
                  </p>
                )}
                {reviewing && updating && (
                  <section
                    aria-label={t`Update source`}
                    className="text-body-sm"
                  >
                    <div className="flex items-center gap-2 mb-2">
                      <span className="text-muted">
                        {preview.commit ? t`Source` : t`Source folder`}
                      </span>
                    </div>
                    <code className={styles.sourcePath}>
                      {importLocation(preview, candidate?.path)}
                    </code>
                  </section>
                )}
                {reviewing && (bound || queuedUpdate?.origin) && (
                  <p className="m-0 text-caption text-muted">
                    {t`Opened from ${bound ? requester(bound.origin) : queuedUpdate?.origin}.`}
                  </p>
                )}
                {reviewing && updateError && error?.message !== updateError && (
                  <p className="m-0">{updateError}</p>
                )}
                {reviewing && (requested || pinned) && preview.commit && (
                  <p className="m-0 break-all text-caption text-muted">
                    {t`Commit ${previewCommitText}`}
                    {pinned && !pinError
                      ? constraint?.reference
                        ? t` (matches the requested commit, verified on ${constraint.reference})`
                        : t` (matches the requested commit, verified on the repository default branch)`
                      : ""}
                  </p>
                )}
                {reviewing && conflict && <p className="m-0">{conflict}</p>}
                {reviewing && updating && !updateId && !requested && (
                  <p>
                    {t`This plugin is already installed. Open its details to manage it.`}
                  </p>
                )}
                {reviewing &&
                  candidate &&
                  (existing?.source !== "bundled" || loading) &&
                  !conflict &&
                  (!existing || !!updateId || requested) && (
                    <PluginAccessReview
                      manifest={candidate.manifest}
                      previousManifest={existing?.manifest}
                      unchangedTrigger={unchangedTrigger}
                      onShowUnchanged={() => setShowUnchanged(true)}
                    />
                  )}
                {reviewing && existing?.source === "bundled" && !loading && (
                  <p className="m-0 text-body-sm">
                    {t`This plugin is included with Buzz. Update Buzz to get its latest version.`}
                  </p>
                )}
                {reviewing &&
                  (updateId || (requested && !conflict)) &&
                  candidate &&
                  existing?.source === "external" &&
                  rollbackWarning && (
                    <p className="m-0 text-body-sm">{rollbackWarning}</p>
                  )}
              </div>
            </section>
          )}
        </div>
      </Dialog>
    </>
  );
}

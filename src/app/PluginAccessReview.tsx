import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { type Ref, useContext, useSyncExternalStore } from "react";
import { AgentsContext } from "../features/agents/react";
import type { RegisteredAgentType } from "../features/agents/service";
import { i18n } from "../features/localization/service";

import { pluginSection } from "../features/agent-harness/sections";
import type { PluginManifest } from "../plugins/api";
import { Accordion } from "../shared/design-system/ui/Accordion";
import { Button } from "../shared/design-system/ui/Button";
import {
  GlobeIcon,
  FolderOpenIcon,
  PlugIcon,
  TerminalWindowIcon,
  MonitorIcon,
} from "../shared/design-system/icons/index";
import styles from "./PluginImport.module.css";

const noSubscribe = () => () => {};
const noTypes = () => EMPTY_TYPES;
const EMPTY_TYPES: readonly RegisteredAgentType[] = [];

function ProgramDetails({
  program,
  args,
}: {
  program: string;
  args: readonly string[];
}) {
  const { t } = useLingui();
  return (
    <>
      <p className="mb-2 mt-1">
        {t`Program: `}
        <code className={styles.sourcePath}>{program}</code>
      </p>
      <p className="mb-1 mt-0">
        {args.length ? t`Arguments:` : t`Arguments: none`}
      </p>
      {args.length > 0 && (
        <ol className="m-0 list-decimal space-y-2 pl-6">
          {args.map((argument, index) => {
            const position = index + 1;
            return (
              <li
                // biome-ignore lint/suspicious/noArrayIndexKey: Argument position is its identity; repeated values are valid.
                key={index}
                aria-label={t`Argument ${position}`}
              >
                <pre className="m-0 whitespace-pre-wrap break-words">
                  <code className={styles.sourcePath}>{argument}</code>
                </pre>
              </li>
            );
          })}
        </ol>
      )}
    </>
  );
}

function hostDeclarations(
  manifest: PluginManifest,
  types: readonly RegisteredAgentType[],
) {
  return [
    ...(manifest.host?.agentExecution ?? []).map((harness) => {
      const agent =
        types.find((type) => type.key === harness)?.title ?? harness;
      return {
        key: `agentExecution:${harness}`,
        signature: `Agent execution: ${harness}`,
        title: msg`Agent execution:`,
        label: msg`Run ${agent} on another host`,
        hint: msg`Can run native agent code and read files on that host. Buzz keeps the agent's identity.`,
        icon: PlugIcon,
        details: <code className={styles.sourcePath}>{harness}</code>,
      };
    }),
    ...(manifest.host?.agentHooks ?? []).map((harness) => {
      const agent =
        types.find((type) => type.key === harness)?.title ?? harness;
      return {
        key: `agentHooks:${harness}`,
        signature: `Agent hooks: ${harness}`,
        title: msg`Agent hooks:`,
        label: msg`Observe and influence ${agent}`,
        hint: msg`Can read hook events and change or block agent actions.`,
        icon: PlugIcon,
        details: <code className={styles.sourcePath}>{harness}</code>,
      };
    }),
    ...(manifest.host?.agentPromptSections ?? []).map((id) => {
      const section = pluginSection(id);
      const title = section?.title ?? id;
      return {
        key: `agentPromptSections:${id}`,
        signature: `Agent instructions: ${id}`,
        title: msg`Agent instructions:`,
        name: msg`Agent instructions ${title}`,
        label: msg`Replace the ${title} instructions for agents`,
        hint: msg`Can replace this part of the base instructions in chats it manages.`,
        icon: PlugIcon,
        details: (
          <p className="m-0">
            {i18n._(
              msg`In a chat this plugin manages, agents get the plugin’s text for ${title} in place of the text Buzz gives them.`,
            )}
            {section?.owner &&
              i18n._(
                msg` Your own choice for this part in Settings → Agent setup still applies there.`,
              )}{" "}
            {i18n._(
              msg`When this plugin first manages a Codex chat that an earlier Buzz version started, that chat starts over once, without its earlier context; on another computer, it asks for a new session.`,
            )}
          </p>
        ),
      };
    }),
    ...(manifest.host?.commands ?? []).map((command) => {
      const program = command.program;
      return {
        key: `command:${command.id}`,
        signature: `Command ${command.id}: ${JSON.stringify([program, ...command.args])} · input: ${command.maxInputBytes === undefined ? "none" : `up to ${command.maxInputBytes} bytes`} · output: up to ${command.maxOutputBytes ?? 4096} bytes`,
        title: msg`Command ${command.id}:`,
        label: msg`Run ${program}`,
        hint: msg`Run a program on your computer.`,
        icon: TerminalWindowIcon,
        details: (
          <>
            <ProgramDetails program={program} args={command.args} />
            <p className="mb-0 mt-2">
              {command.maxInputBytes === undefined
                ? i18n._(msg`Input: none`)
                : i18n._(msg`Input: up to ${command.maxInputBytes} bytes`)}
            </p>
            <p className="m-0">
              {i18n._(
                msg`Output: up to ${command.maxOutputBytes ?? 4096} bytes`,
              )}
            </p>
          </>
        ),
      };
    }),
    ...(manifest.host?.networkOrigins ?? []).map((origin) => ({
      key: `origin:${origin}`,
      signature: `HTTPS origin: ${origin}`,
      title: msg`HTTPS origin:`,
      name: msg`HTTPS origin ${origin}`,
      label: msg`Connect to ${origin}`,
      hint: msg`Buzz can make HTTPS requests to this address for the plugin.`,
      icon: GlobeIcon,
      details: <code className={styles.sourcePath}>{origin}</code>,
    })),
    ...(manifest.host?.publicImages
      ? [
          {
            key: "publicImages",
            signature:
              "Public images: any public HTTPS site · images returned only · no cookies",
            title: msg`Public images:`,
            label: msg`Contact any public website for images`,
            hint: msg`The plugin picks the address, so it can send what it knows to any site in that address. Only images come back, without your cookies.`,
            icon: GlobeIcon,
            details: (
              <p className="m-0">
                {i18n._(
                  msg`Each request goes to port 443 on a public address and follows no redirect: the plugin sees where a redirect points and decides whether to ask again. Only PNG, JPEG, GIF, WebP and AVIF images are returned. The address check can't recognize internal sites that resolve to public addresses, such as those reached through a company VPN, so the plugin has to refuse those itself. Sites see your IP address.`,
                )}
              </p>
            ),
          },
        ]
      : []),
    ...(manifest.host?.publicPages
      ? [
          {
            key: "publicPages",
            signature:
              "Public pages: any public HTTPS site · title, description and image only · no cookies",
            title: msg`Public pages:`,
            label: msg`Contact any public website for link previews`,
            hint: msg`The plugin picks the address, so it can send what it knows to any site in that address. Only a page's title, description, site name, image and icon come back, without your cookies.`,
            icon: GlobeIcon,
            details: (
              <p className="m-0">
                {i18n._(
                  msg`Each request goes to port 443 on a public address and follows no redirect: the plugin sees where a redirect points and decides whether to ask again. Buzz reads at most the page's head and returns only its preview fields, never the page itself. The address check can't recognize internal sites that resolve to public addresses, such as those reached through a company VPN, so the plugin has to refuse those itself. Sites see your IP address.`,
                )}
              </p>
            ),
          },
        ]
      : []),
    ...(manifest.host?.federatedIdentity?.operations ?? []).map((operation) => {
      // The macro captures template values, so an optional authority is
      // hoisted to a string before it becomes a placeholder.
      const federatedAuthority =
        manifest.host?.federatedIdentity?.authority ?? "";
      return {
        key: `federated:${operation.method} ${operation.path}`,
        signature: `Federated authority ${federatedAuthority}: ${operation.method} ${operation.path}`,
        title: msg`Federated authority ${federatedAuthority}:`,
        label: `${operation.method} ${operation.path}`,
        hint: msg`Buzz can call this route with your community session for the plugin.`,
        icon: GlobeIcon,
        details: <code className={styles.sourcePath}>{operation.path}</code>,
      };
    }),
    ...(manifest.host?.processes ?? []).map((process) => {
      const program = process.program;
      return {
        key: `process:${process.id}`,
        signature: `Process ${process.id}: ${JSON.stringify([program, ...(process.args ?? [])])}${process.bundled ? " (bundled with Buzz)" : ""} · artifact: ${JSON.stringify(process.artifact ?? null)} and any further arguments · stdin, full user access`,
        title: msg`Process ${process.id}:`,
        label: msg`Start ${program}`,
        hint: msg`Can start a background process with additional arguments, using your account’s full access.`,
        icon: TerminalWindowIcon,
        details: (
          <>
            <ProgramDetails program={program} args={process.args ?? []} />
            {process.bundled && (
              <p className="mb-0 mt-2">{i18n._(msg`Bundled with Buzz.`)}</p>
            )}
            {process.artifact && (
              <div className="mt-2 break-all">
                <p className="m-0">
                  {i18n._(msg`Executable artifact:`)}{" "}
                  <code>{process.artifact.path}</code>
                </p>
                <p className="m-0">
                  SHA-256: <code>{process.artifact.sha256}</code>
                </p>
                {process.artifact.siblings?.map((sibling) => (
                  <p className="m-0" key={sibling.name}>
                    Sibling <code>{sibling.name}</code>:{" "}
                    <code>{sibling.sha256}</code>
                  </p>
                ))}
              </div>
            )}
            <p className="mb-0 mt-2">
              {i18n._(
                msg`Allows further arguments and standard input, with your account’s full access.`,
              )}
            </p>
          </>
        ),
      };
    }),
    ...(manifest.host?.mcp
      ? [
          {
            key: "mcp",
            signature:
              "MCP servers: tools served to local agents over loopback HTTP",
            title: msg`MCP servers:`,
            label: msg`Provide tools to local agents`,
            hint: msg`Exposes plugin tools through Buzz’s local MCP server.`,
            icon: PlugIcon,
            details: (
              <p className="m-0">
                {i18n._(msg`Tools served to local agents over loopback HTTP.`)}
              </p>
            ),
          },
        ]
      : []),
    ...(manifest.host?.managedFiles
      ? [
          {
            key: "managedFiles",
            signature:
              "Managed files: temporary private saves · no file reading",
            title: msg`Managed files:`,
            label: msg`Save temporary plugin files`,
            hint: msg`Save up to 16 MiB at a time in host-selected private storage, without file-reading access.`,
            icon: FolderOpenIcon,
            details: (
              <p className="m-0">
                {i18n._(
                  msg`Shared storage is limited to 64 MiB and 16 files; any plugin can fill it. Files normally remain for 24 hours, survive plugin unload and app restart, and are removed on a later save after expiry. Explicit app-data erase or user deletion can remove them sooner. This does not grant file reading or arbitrary-path writes.`,
                )}
              </p>
            ),
          },
        ]
      : []),
    ...(manifest.host?.files
      ? [
          {
            key: "files",
            signature:
              "Files: read any file and resolve folders · full user access",
            title: msg`Files:`,
            label: msg`Read your files`,
            hint: msg`Can read any file your account can, and create folders it resolves.`,
            icon: FolderOpenIcon,
            details: (
              <p className="m-0">
                {i18n._(
                  msg`Reads files and resolves folders with your account’s full access.`,
                )}
              </p>
            ),
          },
        ]
      : []),
  ];
}

export function pluginAccessIncreases(
  manifest: PluginManifest,
  previous: PluginManifest,
) {
  const granted = new Set(
    hostDeclarations(previous, []).map((item) => item.signature),
  );
  return hostDeclarations(manifest, []).some(
    (item) => !granted.has(item.signature),
  );
}

export function PluginAccessReview({
  manifest,
  previousManifest,
  unchangedOnly = false,
  unchangedTrigger,
  onShowUnchanged,
}: {
  manifest: PluginManifest;
  previousManifest?: PluginManifest | undefined;
  unchangedOnly?: boolean;
  unchangedTrigger?: Ref<HTMLButtonElement>;
  onShowUnchanged?: () => void;
}) {
  const { t } = useLingui();
  const agents = useContext(AgentsContext);
  const types = useSyncExternalStore(
    agents?.subscribe ?? noSubscribe,
    agents?.types ?? noTypes,
    noTypes,
  );
  const updating = !!previousManifest;
  const declaredDetails = hostDeclarations(manifest, types);
  const previousDetails = previousManifest
    ? hostDeclarations(previousManifest, types)
    : [];
  const previousGrants = previousDetails.map((grant) => grant.signature);
  const removedDetails = previousDetails.filter(
    (grant) => !declaredDetails.some((next) => next.key === grant.key),
  );
  const addedDetails = declaredDetails.filter(
    (grant) => !previousDetails.some((previous) => previous.key === grant.key),
  );
  const changedDetails = declaredDetails.filter((grant) =>
    previousDetails.some(
      (previous) =>
        previous.key === grant.key && previous.signature !== grant.signature,
    ),
  );
  const unchangedDetails = declaredDetails.filter((grant) =>
    previousGrants.includes(grant.signature),
  );
  const hasAccessChanges =
    addedDetails.length + changedDetails.length + removedDetails.length > 0;
  function scopeItem(
    grant: ReturnType<typeof hostDeclarations>[number],
    removed = false,
    compare = updating,
  ) {
    const changed =
      compare &&
      !!previousManifest &&
      !removed &&
      !previousGrants.includes(grant.signature);
    const previous = changed
      ? previousDetails.find((item) => item.key === grant.key)
      : undefined;
    const changeLabel = changed ? (previous ? t` (changed)` : t` (added)`) : "";
    const Icon = grant.icon;
    const detailName =
      "name" in grant
        ? t(grant.name as MessageDescriptor)
        : t(grant.title as MessageDescriptor).slice(0, -1);
    return {
      value: grant.signature,
      title: (
        <span className="flex items-start gap-3 text-left text-body-sm break-words">
          <Icon size={20} aria-hidden="true" className="shrink-0 text-muted" />
          <span className="min-w-0">
            <span className="block font-medium">
              {removed ? t`Removed: ` : ""}
              {typeof grant.label === "string" ? grant.label : t(grant.label)}
              {changeLabel}
            </span>
            <span className="block text-muted">
              {typeof grant.hint === "string" ? grant.hint : t(grant.hint)}
            </span>
          </span>
        </span>
      ),
      content: (
        <section
          aria-label={
            removed
              ? t`Removed ${detailName} details`
              : t`${detailName} details`
          }
          // biome-ignore lint/a11y/noNoninteractiveTabindex: Scroll owner supports keyboard access to long command details.
          tabIndex={0}
          className={styles.technicalDetails}
        >
          <p className="m-0 font-medium">
            {t(grant.title)}
            {changeLabel}
          </p>
          {previous && (
            <>
              <p className="mb-2 mt-3 text-label">{t`Previously`}</p>
              {previous.details}
              <p className="mb-2 mt-3 text-label">{t`After this update`}</p>
            </>
          )}
          {grant.details}
        </section>
      ),
    };
  }
  const allDeclarations = (
    <section aria-label={t`Declared scopes`}>
      {(updating ? unchangedDetails : declaredDetails).length ? (
        <Accordion
          animate
          key={manifest.id}
          items={(updating ? unchangedDetails : declaredDetails).map((grant) =>
            scopeItem(grant, false, false),
          )}
        />
      ) : (
        <p className="m-0">{t`No additional capabilities declared.`}</p>
      )}
    </section>
  );

  if (unchangedOnly) return allDeclarations;
  return (
    <section aria-label={t`Computer access`} className="text-body-sm">
      {updating && (
        <section aria-label={t`Declared access changes`} className="mb-4">
          <p className="mt-0 mb-2 text-label">
            {hasAccessChanges
              ? t`Declared access changes`
              : t`No declared access changes`}
          </p>
          {(
            [
              { id: "added", label: t`Added`, grants: addedDetails },
              { id: "changed", label: t`Changed`, grants: changedDetails },
              { id: "removed", label: t`Removed`, grants: removedDetails },
            ] as const
          ).map(
            ({ id, label, grants }) =>
              grants.length > 0 && (
                <section
                  key={id}
                  aria-label={t`${label} declarations`}
                  className="mt-3"
                >
                  <p className="mt-0 mb-2 text-label">{label}</p>
                  <Accordion
                    animate
                    key={`${manifest.id}-${id}`}
                    items={grants.map((grant) =>
                      scopeItem(grant, id === "removed"),
                    )}
                  />
                </section>
              ),
          )}
        </section>
      )}
      {updating ? (
        <p className="mt-0 mb-4 text-body-sm text-muted" role="note">
          {t`Plugins can access your computer beyond these declarations. Only update code you trust.`}
        </p>
      ) : (
        <Accordion
          animate
          key={`computer-${manifest.id}`}
          items={[
            {
              value: "computer-access",
              title: (
                <span className="flex items-start gap-3 text-left text-body-sm">
                  <MonitorIcon
                    size={20}
                    className="shrink-0 text-muted"
                    aria-hidden="true"
                  />
                  <span>
                    <span className="block font-medium">
                      {t`Computer access`}
                    </span>
                    <span className="block text-muted">
                      {t`Can access files and run programs on your computer.`}
                    </span>
                  </span>
                </span>
              ),
              content: (
                <section
                  aria-label={t`Plugin safety`}
                  className="max-w-prose pl-8 text-body"
                >
                  <h4 className="mb-2 mt-0 text-label">
                    {t`Access beyond this list`}
                  </h4>
                  <p className="m-0">
                    {t`Plugins aren’t sandboxed. They can access your computer beyond these declarations, even when no additional capabilities are listed.`}
                  </p>
                  <p className="mb-0 mt-3 text-muted">
                    {t`These declarations describe what the plugin asks Buzz to do. They don’t limit what its code can do.`}
                  </p>
                </section>
              ),
            },
          ]}
        />
      )}
      {updating
        ? unchangedDetails.length > 0 && (
            <Button
              ref={unchangedTrigger}
              variant="link"
              size="inline"
              onClick={onShowUnchanged}
            >
              {t`View unchanged declarations`}
            </Button>
          )
        : allDeclarations}
    </section>
  );
}

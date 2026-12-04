// How a pull request's state looks and reads, the same in the sidebar, the
// panel and links in messages, and an issue's in links.
import { msg } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";
import {
  CheckCircleIcon,
  CircleDashedIcon,
  GitHubIssueIcon,
  GitMergeIcon,
  GitPullRequestIcon,
  XCircleIcon,
} from "../../shared/design-system/icons/index";
import { i18n } from "../../features/localization/service";
import type { PullState } from "./pull-states";

export const stateIcons = {
  open: GitPullRequestIcon,
  draft: CircleDashedIcon,
  closed: XCircleIcon,
  merged: GitMergeIcon,
};

/** An issue's: one completed is checked off, as on GitHub, and one not
 * planned is crossed out, as a closed pull request is here. */
export const issueIcons = {
  open: GitHubIssueIcon,
  completed: CheckCircleIcon,
  "not planned": XCircleIcon,
};

type Read = Readonly<{
  state?: PullState | undefined;
  /** It could not be read. */
  failed?: boolean | undefined;
}>;

/** A pull's state word, displayed inside describePull's notes. */
const PULL_STATE_WORDS: Record<PullState["state"], MessageDescriptor> = {
  open: msg`open`,
  draft: msg`draft`,
  merged: msg`merged`,
  closed: msg`closed`,
};

/** The words for what the icon shows. */
export function describePull({ state, failed }: Read) {
  if (failed) return i18n._(msg`Pull request, unavailable`);
  if (!state) return i18n._(msg`Pull request`);
  const notes = [i18n._(PULL_STATE_WORDS[state.state])];
  if (state.state === "open" || state.state === "draft") {
    if (state.checks === "failure") notes.push(i18n._(msg`checks failing`));
    if (state.checks === "pending") notes.push(i18n._(msg`checks running`));
    if (state.conflicts) notes.push(i18n._(msg`conflicts`));
  }
  const text = notes.join(", ");
  return i18n._(msg`Pull request, ${text}`.id, { text });
}

/** The tone a pull request shows: its state, or whether an open one needs
 * attention. */
export function pullTone({ state }: Read) {
  if (!state) return "unknown";
  if (state.state !== "open") return state.state;
  if (state.checks === "failure" || state.conflicts) return "failure";
  return state.checks === "pending" ? "pending" : "open";
}

/** What an issue's icon shows: open, or why it was closed. */
export const issueState = (state: PullState) =>
  state.state === "closed" ? (state.reason ?? "completed") : "open";

/** An issue's state word, displayed inside describeIssue. */
const ISSUE_STATE_WORDS: Record<
  "open" | "completed" | "not planned",
  MessageDescriptor
> = {
  open: msg`open`,
  completed: msg`completed`,
  "not planned": msg`not planned`,
};

/** The words for what an issue's icon shows. */
export function describeIssue({ state, failed }: Read) {
  if (failed) return i18n._(msg`Issue, unavailable`);
  if (!state) return i18n._(msg`Issue`);
  const shown = issueState(state);
  if (shown === "open") return i18n._(msg`Issue, open`);
  const word = i18n._(ISSUE_STATE_WORDS[shown]);
  return i18n._(msg`Issue, closed as ${word}`.id, { word });
}

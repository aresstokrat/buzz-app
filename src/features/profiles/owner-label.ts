import { useRef } from "react";
import { msg } from "@lingui/core/macro";
import { i18n } from "../localization/service";

/** The wording for an agent's verified owner, shared by the member list,
 * mention menu, agent profile and message bylines. */
export const YOUR_AGENT = i18n._(msg`Your agent`);
export const OWNER_SUFFIX = i18n._(msg`’s agent`);

export const agentOwnerLabel = (
  owner: string,
  viewer: string | undefined,
  ownerName: string,
) =>
  owner === viewer
    ? YOUR_AGENT
    : i18n._(msg`${ownerName}’s agent`.id, { ownerName });

/** An owner button's accessible name: its visible text first (WCAG 2.5.3),
 * then where it goes. The viewer's name is added once it is known. */
export const ownerProfileButtonLabel = (
  visible: string,
  ownerName: string,
  isViewer: boolean,
) =>
  isViewer && ownerName
    ? i18n._(msg`${visible}, open owner profile: ${ownerName} (you)`.id, {
        visible,
        ownerName,
      })
    : i18n._(msg`${visible}, open owner profile`.id, { visible });

/** The owner's real name, or undefined while only a fallback is known. */
export function knownOwnerName(
  profile:
    | { name?: string | undefined; nameIsFallback?: true | undefined }
    | undefined,
) {
  return (!profile?.nameIsFallback && profile?.name?.trim()) || undefined;
}

/** True once a label that was missing at mount shows up, so only a late name
 * fades in; a cached one, a remount or a row scrolled back shows at once. */
export function useArrivesLate(shown: boolean) {
  const missingAtMount = useRef(!shown);
  return missingAtMount.current && shown;
}

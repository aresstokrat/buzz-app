import { msg } from "@lingui/core/macro";
import type { ChannelMessage } from "../relay/contracts";
import { i18n } from "../localization/service";

export const DELIVERY_GRACE_MS = 10_000;
export function deliveryFeedback(
  row: Pick<ChannelMessage, "delivery" | "createdAt" | "deliveryError">,
  now: number,
) {
  if (
    !row.delivery ||
    row.delivery === "seen" ||
    // Only an unconfirmed send waits; a failed one is already known.
    (row.delivery !== "failed" &&
      now < row.createdAt * 1000 + DELIVERY_GRACE_MS)
  )
    return undefined;
  const deliveryError = row.deliveryError;
  if (row.delivery === "failed")
    return i18n._(msg`Couldn’t send this message.`);
  return deliveryError
    ? i18n._(msg`Delivery not yet confirmed. ${deliveryError}`)
    : i18n._(msg`Delivery not yet confirmed.`);
}

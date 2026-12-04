import { useSyncExternalStore } from "react";
import { useLingui } from "@lingui/react/macro";
import { Button } from "../../shared/design-system/ui/Button";
import { ToastNotice } from "../../shared/design-system/ui/Toast";
import type { Updates } from "./updates";

/** Offers restart once a downloaded update is ready, except while Settings shows it inline; dismissal lasts until it resolves. */
export function UpdateNotice({ updates }: { updates: Updates }) {
  const { t } = useLingui();
  const status = useSyncExternalStore(
    updates.subscribe,
    updates.snapshot,
    updates.snapshot,
  );
  const inline = useSyncExternalStore(
    updates.subscribe,
    updates.inlineVisible,
    updates.inlineVisible,
  );
  const dismissed = useSyncExternalStore(
    updates.subscribe,
    updates.noticeDismissed,
    updates.noticeDismissed,
  );
  const recovery = useSyncExternalStore(
    updates.subscribe,
    updates.noticeRecovery,
    updates.noticeRecovery,
  );
  const { state } = status;
  const visible = state === "ready" || state === "installing" || recovery;
  if (!visible || dismissed || inline) return null;
  const pending = [
    "checking",
    "available",
    "downloading",
    "installing",
  ].includes(state);
  const descriptions = {
    idle: t`Click to update`,
    ready: t`Click to update`,
    installing: t`Updating`,
    checking: t`Checking for updates…`,
    available: t`Preparing update…`,
    downloading: t`Downloading update…`,
    "up-to-date": t`You're on the latest version.`,
    unavailable:
      t`Automatic updates aren't available on this build. Download the latest release manually.`,
    error: "",
  };
  return (
    <ToastNotice
      title={
        state === "error"
          ? t`Update failed`
          : recovery
            ? t`Software Updates`
            : t`Ready to update!`
      }
      description={
        status.state === "error" ? status.message : descriptions[state]
      }
      tone={state === "error" ? "error" : "info"}
      onDismiss={updates.dismissNotice}
      closeLabel={t`Dismiss update notification`}
    >
      <Button
        type="button"
        size="sm"
        loading={pending}
        onClick={() =>
          void (state === "ready"
            ? updates.installAndRelaunch()
            : updates.checkForUpdate())
        }
      >
        {state === "ready" || state === "installing"
          ? t`Update now`
          : t`Retry`}
      </Button>
    </ToastNotice>
  );
}

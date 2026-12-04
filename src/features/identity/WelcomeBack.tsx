import { useLingui } from "@lingui/react/macro";
import { decode } from "nostr-tools/nip19";
import { Button } from "../../shared/design-system/ui/Button";
import { Avatar } from "../../shared/design-system/ui/Avatar";
import { CaretRightIcon } from "../../shared/design-system/icons";
import { abbreviatedPublicKey } from "../../shared/identity/public-key";

/** Select the linked identity before entering its existing recovery flow. */
export function WelcomeBack({
  npub,
  email,
  profile,
  onRestore,
  onImport,
  onSwitchAccount,
}: {
  npub: string;
  email?: string | undefined;
  profile?: { name: string; picture: string } | undefined;
  onRestore?: (() => void) | undefined;
  onImport: () => void;
  onSwitchAccount: () => void;
}) {
  const { t } = useLingui();
  const name = profile?.name.trim();
  const title = name || t`Saved key`;
  const decoded = decode(npub);
  const label =
    decoded.type === "npub" ? abbreviatedPublicKey(decoded.data) : npub;
  const restoreLabel = name ? t`Continue with ${name}` : title;
  return (
    <>
      <div>
        <h1
          id="welcome-title"
          tabIndex={-1}
          className="text-heading text-standard"
        >
          {name ? t`Welcome back` : t`Continue with this key`}
        </h1>
        <p className="mt-2 text-body text-subtle">
          {name
            ? t`Continue with your Buzz profile.`
            : t`We found the key to your account.`}
        </p>
        {email && (
          <p className="mt-2 break-words text-body-sm text-subtle">
            {t`Signed in as ${email}`}
          </p>
        )}
      </div>
      <div className="grid auto-rows-fr gap-2">
        <Button
          shape="control"
          size="row"
          aria-label={t`${restoreLabel}, ${label}`}
          data-return-focus={onRestore ? "restore" : "import"}
          onClick={onRestore ?? onImport}
        >
          <span className="flex w-full items-center gap-3 text-left">
            {(name || profile?.picture) && (
              <Avatar
                alt=""
                src={profile?.picture}
                fallback={name || ""}
                fallbackSurface="panel"
                size="large"
              />
            )}
            <span className="min-w-0 flex-1">
              <span className="block truncate text-label">{title}</span>
              <span
                className="block whitespace-nowrap text-body-sm text-subtle"
                title={npub}
              >
                {label}
              </span>
            </span>
            <CaretRightIcon size={20} aria-hidden="true" />
          </span>
        </Button>
        <Button shape="control" size="row" onClick={onSwitchAccount}>
          <span className="flex w-full items-center gap-3 text-left">
            <span className="min-w-0 flex-1 text-label">
              {t`Use a different account`}
            </span>
            <CaretRightIcon size={20} aria-hidden="true" />
          </span>
        </Button>
      </div>
    </>
  );
}

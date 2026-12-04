import { SettingsGroup } from "../shared/design-system/ui/SettingsGroup";
import { Header, InlineHeader } from "../shared/design-system/ui/Header";
import { ToastNotice } from "../shared/design-system/ui/Toast";
import { SwitchPreferenceRow } from "../shared/design-system/ui/SwitchPreferenceRow";
import { Button } from "../shared/design-system/ui/Button";
import { PreferenceRow } from "../shared/design-system/ui/PreferenceRow";
import { Select } from "../shared/design-system/ui/Select";
import { UnreadIndicatorSettings } from "./UnreadIndicatorSettings";
import { usePermissionCheck } from "./usePermissionCheck";
import { useLingui } from "@lingui/react/macro";
import { msg } from "@lingui/core/macro";
import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import type { NotificationsService } from "../features/notifications/service";
import type { NotificationCategory } from "../features/notifications/preferences";
import {
  RECOMMENDED_SOUND_BY_CATEGORY,
  SOUND_NAMES,
  type SoundName,
} from "../features/notifications/sound";
import styles from "./NotificationSettings.module.css";

// Reference row order: direct messages, mentions, thread replies.
const SOUND_ROWS: readonly NotificationCategory[] = [
  "direct",
  "mention",
  "thread",
  "agent",
];

// Display-text owners for the technical notification categories; the service
// and sound label values stay English. The sound spelling keeps "@" for mentions.
const CATEGORY_MESSAGES = {
  direct: msg`Direct messages`,
  mention: msg`Mentions`,
  thread: msg`Thread replies`,
  agent: msg`Solo chat completions`,
};
const SOUND_MESSAGES = {
  ...CATEGORY_MESSAGES,
  mention: msg`@Mentions`,
};

/** True only for the built-in categories this screen owns display text for. */
function isBuiltinCategory(key: string): key is keyof typeof CATEGORY_MESSAGES {
  return Object.hasOwn(CATEGORY_MESSAGES, key);
}

function AlertSoundRow({
  category,
  value,
  disabled,
  onChange,
}: {
  category: NotificationCategory;
  value: SoundName;
  disabled: boolean;
  onChange: (next: SoundName) => void;
}) {
  const { t } = useLingui();
  const recommended = RECOMMENDED_SOUND_BY_CATEGORY[category];

  const names = [
    "silent",
    recommended,
    ...SOUND_NAMES.filter((name) => name !== recommended).sort(),
  ];
  return (
    <PreferenceRow
      title={t(SOUND_MESSAGES[category])}
      disabled={disabled}
      trailing={
        <Select
          label={t(SOUND_MESSAGES[category])}
          variant="compact"
          disabled={disabled}
          value={value}
          valueLabel={value === "silent" ? t`Silent` : value}
          groups={[
            {
              label: "",
              options: names.map((name) => ({
                value: name,
                label:
                  name === "silent"
                    ? t`Silent`
                    : name === recommended
                      ? t`${name} rec.`
                      : name,
              })),
            },
          ]}
          onValueChange={(next) => onChange(next as SoundName)}
        />
      }
    />
  );
}

export function NotificationSettings({
  notifications,
  active = true,
}: {
  notifications: NotificationsService;
  active?: boolean;
}) {
  const { t, i18n } = useLingui();
  const state = useSyncExternalStore(
    notifications.subscribe,
    notifications.snapshot,
  );
  const { preferences, permission } = state;
  const [checking, checkPermission] = usePermissionCheck(() =>
    notifications.refreshPermission(),
  );
  const preview = useRef<{
    category: NotificationCategory;
    name: SoundName;
  } | null>(null);
  const previewAudio = useRef<HTMLAudioElement | null>(null);
  const stopPreview = useCallback((owner?: HTMLAudioElement) => {
    const audio = previewAudio.current;
    if (owner && audio !== owner) return;
    previewAudio.current = null;
    if (audio) {
      audio.onended = null;
      audio.onpause = null;
      audio.onerror = null;
      audio.pause();
    }
    preview.current = null;
  }, []);
  const previewSound = useCallback(
    (category: NotificationCategory, name: SoundName) => {
      stopPreview();
      if (name === "silent") return;
      try {
        const audio = new Audio(`/sounds/${name}.mp3`);
        previewAudio.current = audio;
        preview.current = { category, name };
        const stop = () => stopPreview(audio);
        audio.onended = stop;
        audio.onpause = stop;
        audio.onerror = stop;
        void audio.play().catch(stop);
      } catch {
        stopPreview();
      }
    },
    [stopPreview],
  );
  useEffect(
    () => () => {
      const audio = previewAudio.current;
      previewAudio.current = null;
      if (audio) {
        audio.onended = null;
        audio.onpause = null;
        audio.onerror = null;
        audio.pause();
      }
    },
    [],
  );
  useEffect(() => {
    if (
      preview.current &&
      (!active ||
        !preferences.enabled ||
        !preferences.sound ||
        preferences.categories[preview.current.category] === false ||
        preferences.sounds[preview.current.category] !== preview.current.name)
    )
      stopPreview();
  }, [active, preferences, stopPreview]);
  const desktopAlertsEnabled = !state.developmentPaused && preferences.enabled;
  const permissionStatus = state.developmentPaused
    ? t`Notifications are paused by your local development setting. Remove BUZZ_DEV_NOTIFICATIONS=0 from .env.local and restart the dev server to resume normal behavior. Your saved alert choices are unchanged.`
    : state.requesting
      ? t`Waiting for system permission…`
      : permission === "denied"
        ? t`Notifications are off. Turn them on in your browser or system settings.`
        : permission === "unsupported"
          ? t`This build can’t show system notifications.`
          : permission === "default"
            ? t`Allow notifications to receive alerts.`
            : null;
  return (
    <section
      className={styles.root}
      aria-labelledby="notification-settings-title"
      lang={i18n.locale}
    >
      <Header id="notification-settings-title" title={t`Notifications`} />
      <div className="grid grid-cols-1 gap-section-gap">
        <section aria-labelledby="notification-categories-title">
          <InlineHeader
            id="notification-categories-title"
            title={t`Notify me about`}
          />
          <SettingsGroup>
            {state.categories.map(({ key, label }) => {
              const builtin = isBuiltinCategory(key);
              const displayLabel = builtin
                ? t(CATEGORY_MESSAGES[key])
                : label;
              // Original plugin labels are third-party English: mark the
              // fallback row with its own source language instead of the
              // translated section language.
              return builtin ? (
                <SwitchPreferenceRow
                  key={key}
                  label={displayLabel}
                  checked={preferences.categories[key] !== false}
                  onCheckedChange={(enabled) =>
                    notifications.updatePreferences({
                      categories: { ...preferences.categories, [key]: enabled },
                    })
                  }
                />
              ) : (
                <div key={key} lang="en">
                  <SwitchPreferenceRow
                    label={displayLabel}
                    checked={preferences.categories[key] !== false}
                    onCheckedChange={(enabled) =>
                      notifications.updatePreferences({
                        categories: { ...preferences.categories, [key]: enabled },
                      })
                    }
                  />
                </div>
              );
            })}
          </SettingsGroup>
        </section>
        <section id="setting-delivery" aria-label={t`Desktop delivery`}>
          <InlineHeader title={t`Delivery`} />
          <SettingsGroup>
            <SwitchPreferenceRow
              label={t`Desktop alerts`}
              checked={desktopAlertsEnabled}
              disabled={state.developmentPaused}
              onCheckedChange={(enabled) =>
                notifications.updatePreferences({ enabled })
              }
            />
            {(desktopAlertsEnabled || state.developmentPaused) &&
              (permissionStatus ||
                (!state.systemManaged && !state.developmentPaused)) && (
                <div
                  className={styles.permission}
                  data-warning={
                    state.developmentPaused ||
                    permission === "denied" ||
                    permission === "default" ||
                    permission === "unsupported" ||
                    undefined
                  }
                >
                  {permissionStatus && (
                    <p role="status" className="text-body-sm">
                      {permissionStatus}
                    </p>
                  )}
                  {!state.systemManaged && !state.developmentPaused && (
                    <div className={styles.actions}>
                      {permission === "default" && (
                        <Button
                          type="button"
                          size="sm"
                          variant="link"
                          disabled={state.requesting}
                          onClick={() => void notifications.requestPermission()}
                        >
                          {t`Allow notifications`}
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        variant="link"
                        disabled={state.requesting}
                        loading={checking}
                        onClick={checkPermission}
                      >
                        {t`Check permission`}
                      </Button>
                    </div>
                  )}
                </div>
              )}
            {desktopAlertsEnabled && (
              <div className={styles.nestedPreferences}>
                <SwitchPreferenceRow
                  id="setting-viewing"
                  label={t`Notify while viewing`}
                  description={t`Include direct messages in the conversation you’re viewing.`}
                  checked={preferences.notifyWhileViewing}
                  onCheckedChange={(notifyWhileViewing) =>
                    notifications.updatePreferences({ notifyWhileViewing })
                  }
                />
                <SwitchPreferenceRow
                  id="setting-sound"
                  label={t`Sound`}
                  description={t`Choose a sound to preview it.`}
                  checked={preferences.sound}
                  onCheckedChange={(sound) =>
                    notifications.updatePreferences({ sound })
                  }
                />
                {preferences.sound && (
                  <div className={styles.soundRows}>
                    {SOUND_ROWS.map((category) => (
                      <AlertSoundRow
                        key={category}
                        category={category}
                        disabled={preferences.categories[category] === false}
                        value={preferences.sounds[category]}
                        onChange={(next) => {
                          if (next === preferences.sounds[category]) return;
                          notifications.updatePreferences({
                            sounds: {
                              ...preferences.sounds,
                              [category]: next,
                            },
                          });
                          previewSound(category, next);
                        }}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}
          </SettingsGroup>
        </section>
        <UnreadIndicatorSettings
          indicator={notifications.indicator}
          active={active}
        />
        {active && state.preferencesError && (
          <ToastNotice
            title={t`Notification choices weren’t saved`}
            description={state.preferencesError}
            descriptionLang="en"
            lang={i18n.locale}
          >
            <Button
              type="button"
              size="sm"
              onClick={() => notifications.updatePreferences({})}
            >
              {t`Retry saving choices`}
            </Button>{" "}
            <Button
              type="button"
              size="sm"
              onClick={() => notifications.reloadPreferences()}
            >
              {t`Reload saved choices`}
            </Button>
          </ToastNotice>
        )}
        {active && state.error && (
          <ToastNotice
            title={t`Buzz couldn’t send the notification`}
            description={state.error}
            descriptionLang="en"
            lang={i18n.locale}
          />
        )}
      </div>
    </section>
  );
}

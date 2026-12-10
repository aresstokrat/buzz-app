import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { useRef, useState } from "react";
import { i18n } from "../../features/localization/service";
import type { ChannelMessage } from "../../features/relay/contracts";
import type { RelaySession } from "../../features/relay/session";
import { messagePreview } from "../../features/notifications/content";
import { Button } from "../../shared/design-system/ui/Button";
import { Dialog } from "../../shared/design-system/ui/Dialog";
import { Field } from "../../shared/design-system/ui/Field";
import { Select } from "../../shared/design-system/ui/Select";
import { Input } from "../../shared/design-system/ui/Input";
import { Textarea } from "../../shared/design-system/ui/Textarea";
import {
  CUSTOM_DEFAULT_TIME,
  TIME_PRESETS,
  customDefaultDate,
  formatDue,
  parseCustomDateTime,
  shiftedFrom,
  todayDateString,
} from "./model";
import styles from "./Reminders.module.css";

/** "Remind me" for one message: a preset or custom time, plus an optional note. */
export function RemindDialog({
  message,
  session,
  close,
}: {
  message: ChannelMessage;
  session: RelaySession;
  close(): void;
}) {
  const { t } = useLingui();
  const fields = useRef<HTMLDivElement>(null);
  const [when, setWhen] = useState(TIME_PRESETS[0]?.label ?? "custom");
  const [note, setNote] = useState("");
  const [date, setDate] = useState(customDefaultDate);
  const [time, setTime] = useState(CUSTOM_DEFAULT_TIME);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const custom = parseCustomDateTime(date, time);
  const shiftedDue =
    custom !== null && shiftedFrom(time, custom)
      ? formatDue(custom)
      : undefined;
  const problem = custom === null ? customTimeProblem(date, time) : undefined;
  const preset = TIME_PRESETS.find((item) => item.label === when);
  const submit = async (notBefore: number) => {
    const reminders = session.reminders;
    if (!reminders || pending) return;
    setPending(true);
    setFailed(false);
    try {
      await reminders.create(
        {
          eventId: message.id,
          channelId: message.channelId,
          preview: messagePreview(message.content),
          authorPubkey: message.authorId,
        },
        notBefore,
        note,
      );
      close();
    } catch {
      setFailed(true);
      setPending(false);
    }
  };
  return (
    <Dialog
      size="compact"
      open
      dismissOnOutsideClick={false}
      onOpenChange={(open) => !open && close()}
      preventClose={pending}
      initialFocus={(type) =>
        type === "touch" || window.matchMedia?.("(pointer: coarse)").matches
          ? (fields.current?.closest<HTMLElement>('[role="dialog"]') ?? null)
          : (fields.current?.querySelector<HTMLElement>('[role="combobox"]') ??
            null)
      }
      title={t`Remind me`}
      description={t`Choose when to be reminded about this message.`}
      actions={
        <>
          <Button disabled={pending} onClick={close}>
            {t`Cancel`}
          </Button>
          <Button
            variant="prominent"
            loading={pending}
            disabled={pending || (!preset && custom === null)}
            onClick={() => {
              const at = preset ? preset.at() : parseCustomDateTime(date, time);
              if (at !== null) void submit(at);
            }}
          >
            {t`Set reminder`}
          </Button>
        </>
      }
    >
      <div ref={fields} className={styles.form}>
        <Select
          label={t`When`}
          variant="field"
          value={when}
          disabled={pending}
          onValueChange={setWhen}
          groups={[
            {
              label: "",
              options: [
                ...TIME_PRESETS.map((item) => ({
                  value: item.label,
                  label:
                    item.label === "In 30 minutes"
                      ? t`In 30 minutes`
                      : item.label === "In 1 hour"
                        ? t`In 1 hour`
                        : item.label === "In 3 hours"
                          ? t`In 3 hours`
                          : item.label === "Tomorrow at 9am"
                            ? t`Tomorrow at 9am`
                            : item.label === "Next Monday at 9am"
                              ? t`Next Monday at 9am`
                              : item.label,
                })),
                { value: "custom", label: t`Custom date & time` },
              ],
            },
          ]}
        />
        {when === "custom" && (
          <>
            <div className={styles.custom}>
              <Field
                label={t`Reminder date`}
                error={problem?.field === "date" && problem.message}
              >
                <Input
                  type="date"
                  min={todayDateString()}
                  value={date}
                  disabled={pending}
                  onChange={(event) => setDate(event.target.value)}
                />
              </Field>
              <Field
                label={t`Reminder time`}
                error={problem?.field === "time" && problem.message}
              >
                <Input
                  type="time"
                  value={time}
                  disabled={pending}
                  onChange={(event) => setTime(event.target.value)}
                />
              </Field>
            </div>
            {custom !== null && shiftedFrom(time, custom) && (
              <p role="status" className="text-body-sm text-subtle">
                {t`That time is skipped by daylight saving. The reminder will be set for ${shiftedDue}.`}
              </p>
            )}
          </>
        )}
        <Field label={t`Note (optional)`}>
          <Textarea
            placeholder={t`What do you want to follow up on?`}
            rows={2}
            maxLength={4096}
            value={note}
            disabled={pending}
            onChange={(event) => setNote(event.target.value)}
          />
        </Field>
        {failed && (
          <p role="alert" className="text-body text-subtle">
            {t`The reminder could not be saved. Try again.`}
          </p>
        )}
      </div>
    </Dialog>
  );
}

const unparsed = (local: string) => Number.isNaN(new Date(local).getTime());

/** Why a custom date and time can't be saved, and which field to fix. */
function customTimeProblem(date: string, time: string) {
  if (!date)
    return { field: "date", message: i18n._(msg`Choose a date.`) } as const;
  if (!time)
    return { field: "time", message: i18n._(msg`Choose a time.`) } as const;
  // Date inputs accept 5-digit years, which Date can't parse.
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || unparsed(`${date}T00:00`))
    return {
      field: "date",
      message: i18n._(msg`Enter a valid date.`),
    } as const;
  if (unparsed(`${date}T${time}`))
    return {
      field: "time",
      message: i18n._(msg`Enter a valid time.`),
    } as const;
  if (date < todayDateString())
    return {
      field: "date",
      message: i18n._(msg`That date has passed. Choose a later date.`),
    } as const;
  return {
    field: "time",
    message: i18n._(msg`That time has passed. Choose a later time.`),
  } as const;
}

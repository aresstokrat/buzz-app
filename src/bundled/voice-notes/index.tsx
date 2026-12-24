import { useLingui } from "@lingui/react/macro";
import { msg } from "@lingui/core/macro";
import { i18n } from "../../features/localization/service";
import { MicrophoneIcon } from "../../shared/design-system/icons";
import type { PluginModule } from "../../plugins/api";
import type { ComposerToolProps } from "../../features/conversation/contracts";
import { VoiceCapture } from "./VoiceCapture";
import { VoiceNoteCard } from "./VoiceNoteCard";
import { isVoiceNoteAttachment } from "./audio";
import { IconButton } from "../../shared/design-system/ui/IconButton";

export const inject = ["conversation"];
export const apply: PluginModule["apply"] = (ctx) => {
  // The recorder takes over the composer until the note is kept or dropped.
  const record = ({
    capture,
    focus,
  }: Pick<ComposerToolProps, "capture" | "focus">) =>
    capture?.(({ accept, cancel }) => (
      <VoiceCapture
        accept={(recording) => {
          const accepted = accept(recording);
          if (accepted) focus();
          return accepted;
        }}
        cancel={() => {
          cancel();
          focus();
        }}
      />
    ));
  ctx.conversation.registerTool({
    id: "recorder",
    title: i18n._(msg`Voice Notes`),
    // After the host's formatting (-20), before issues and other plugins.
    order: -15,
    component: ({ session, disabled, capture, focus }) => {
      const { t } = useLingui();
      return session.attachments && capture ? (
        <IconButton
          type="button"
          size="sm"
          aria-label={t`Record voice note`}
          title={t`Record voice note`}
          disabled={disabled}
          onClick={() => record({ capture, focus })}
          icon={<MicrophoneIcon size={16} aria-hidden="true" />}
        />
      ) : null;
    },
    menuComponent: ({ session, disabled, capture, focus, Row }) =>
      session.attachments && capture ? (
        <Row
          label={i18n._(msg`Voice note`)}
          icon={<MicrophoneIcon size={16} aria-hidden="true" />}
          disabled={disabled}
          onSelect={() => record({ capture, focus })}
        />
      ) : null,
  });
  ctx.conversation.registerAttachment({
    id: "player",
    title: i18n._(msg`Voice note`),
    matches: (attachment) =>
      attachment.voiceNote === true ||
      isVoiceNoteAttachment({
        m: attachment.mime ?? "",
        filename: attachment.name ?? "",
      }),
    component: ({ attachment, source, onRemove, size }) => (
      <VoiceNoteCard
        size={size === "small" ? size : undefined}
        source={source}
        downloadName={attachment.name ?? ""}
        {...(attachment.duration === undefined
          ? {}
          : { duration: attachment.duration })}
        {...(attachment.waveform ? { waveform: attachment.waveform } : {})}
        {...(onRemove ? { onRemove } : {})}
      />
    ),
  });
};

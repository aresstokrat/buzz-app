import { msg } from "@lingui/core/macro";
import { i18n } from "../features/localization/service";

/** Matches Buzz desktop's thread-summary recency ladder (dateFormatters.ts). */
export function relativeTimestamp(
  unixSeconds: number,
  nowSeconds = Date.now() / 1000,
) {
  const age = Math.max(0, nowSeconds - unixSeconds);
  if (age < 60) return i18n._(msg`just now`);
  if (age < 3600)
    return i18n._(
      msg`{n, plural, one {# minute} few {# minutes} many {# minutes} other {# minutes}} ago`.id,
      { n: Math.floor(age / 60) },
    );
  if (age < 86400)
    return i18n._(
      msg`{n, plural, one {# hour} few {# hours} many {# hours} other {# hours}} ago`.id,
      { n: Math.floor(age / 3600) },
    );
  if (age < 604800)
    return i18n._(
      msg`{n, plural, one {# day} few {# days} many {# days} other {# days}} ago`.id,
      { n: Math.floor(age / 86400) },
    );
  return i18n._(
    msg`on ${new Date(unixSeconds * 1000).toLocaleDateString(i18n.locale, { month: "short", day: "numeric" })}`,
  );
}

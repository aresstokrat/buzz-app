import { msg } from "@lingui/core/macro";
import { useSyncExternalStore } from "react";
import type { PluginModule } from "../../plugins/api";
import type { Agents } from "../../features/agents/service";
import type { Navigation } from "../../features/navigation/controller";
import type { RelayData } from "../../features/relay/service";
import type { SettingsCard } from "../../features/settings/service";
import { i18n } from "../../features/localization/service";
import { ChartBarIcon } from "../../shared/design-system/icons";
import { UsagePage } from "./UsagePage";

export const inject = ["settingsCards", "agents", "navigation", "relay"];
export const apply: PluginModule["apply"] = (ctx) => {
  const { agents, navigation, relay } = ctx;
  // The title resolves at registration, so Settings search would otherwise
  // match the startup language's name forever. Re-register on a language
  // change.
  const card: Omit<SettingsCard, "title"> = {
    id: "usage",
    icon: ChartBarIcon,
    group: "Plugins",
    component: () => (
      <UsageCard agents={agents} relay={relay} open={navigation.open} />
    ),
  };
  let remove: (() => void) | undefined;
  const show = () => {
    remove?.();
    remove = ctx.settingsCards.register({
      ...card,
      title: i18n._(msg`Usage`),
    });
  };
  show();
  const off = i18n.on("change", show);
  ctx.effect(() => () => {
    off();
    remove?.();
  });
};

/** Each community's filters are its own: a switch shows that community's. */
function UsageCard({
  agents,
  relay,
  open,
}: {
  agents: Agents;
  relay: RelayData;
  open: Navigation["open"];
}) {
  const scope = useSyncExternalStore(
    relay.subscribe,
    () => relay.snapshot().scope,
    () => relay.snapshot().scope,
  );
  return (
    <UsagePage key={scope} viewScope={scope} agents={agents} open={open} />
  );
}

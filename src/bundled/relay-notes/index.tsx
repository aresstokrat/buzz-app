import { msg } from "@lingui/core/macro";
import { i18n } from "../../features/localization/service";
import type { PluginModule } from "../../plugins/api";
import { NotesPage } from "./NotesPage";
import { notesRoute } from "./routes";

export const inject = ["pages", "relay", "navigation", "panels"];
export const apply: PluginModule["apply"] = (ctx) => {
  const relay = ctx.relay;
  ctx.pages.register({
    id: "notes",
    title: i18n._(msg`Shared notes`),
    layout: "workspace",
    primary: true,
    placement: "dock",
    route: { version: 1, validate: (params) => !!notesRoute(params) },
    component: (props) => (
      <NotesPage
        {...props}
        relay={relay}
        navigator={ctx.navigation}
        panels={ctx.panels}
      />
    ),
  });
};

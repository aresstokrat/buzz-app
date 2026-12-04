import { msg } from "@lingui/core/macro";
import { i18n } from "../../features/localization/service";
import type { PluginModule } from "../../plugins/api";
import { MermaidDiagram } from "./MermaidDiagram";
import { MermaidExpand } from "./MermaidExpand";

export const inject = ["conversation"];
export const apply: PluginModule["apply"] = (ctx) => {
  ctx.conversation.registerCodeBlock({
    id: "mermaid",
    title: i18n._(msg`Mermaid diagram`),
    matches: (language) => language.toLowerCase() === "mermaid",
    component: MermaidDiagram,
    action: MermaidExpand,
  });
};

import type { PluginServerContext } from "@getpaseo/plugin/server";
import { paseoScript } from "./server/scripts";
import { startScriptRpc } from "./shared/run";

export default function contribute(server: PluginServerContext) {
  server.handle(startScriptRpc, async ({ workspaceId, scriptName }) => {
    await paseoScript("start", workspaceId, scriptName);
    return {};
  });
  return () => {};
}

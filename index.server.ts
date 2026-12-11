import type { PluginServerContext } from "@getpaseo/plugin/server";
import { paseoScript } from "./server/scripts";
import { startScriptRpc, stopScriptRpc } from "./shared/run";

export default function contribute(server: PluginServerContext) {
  server.handle(startScriptRpc, async ({ workspaceId, scriptName }) => {
    await paseoScript("start", workspaceId, scriptName);
    return {};
  });
  server.handle(stopScriptRpc, async ({ workspaceId, scriptName }) => {
    await paseoScript("stop", workspaceId, scriptName);
    return {};
  });
  return () => {};
}

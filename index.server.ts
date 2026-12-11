import type { PluginServerContext } from "@getpaseo/plugin/server";
import { ScriptWatcher, startScript } from "./server/scripts";
import { scriptChangesSubscription, startScriptRpc } from "./shared/run";

export default function contribute(server: PluginServerContext) {
  const watcher = new ScriptWatcher();

  server.handle(startScriptRpc, async ({ workspaceId, scriptName }) => {
    await startScript(workspaceId, scriptName);
    watcher.watch(workspaceId);
    return {};
  });

  server.handle(scriptChangesSubscription, (_input, { push, signal }) => {
    const stop = watcher.listen((workspaceId, scripts) => void push({ workspaceId, scripts }));
    signal.addEventListener("abort", stop, { once: true });
  });

  return () => watcher.close();
}

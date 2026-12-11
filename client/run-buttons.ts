import type {
  PluginButton,
  PluginButtonRegistration,
  PluginClientContext,
} from "@getpaseo/plugin/client";
import { scriptChangesSubscription, startScriptRpc, type ScriptState } from "../shared/run";
import { Spinner } from "./spinner";

// Derived from the SDK the plugin is handed: a client bundle may only import @getpaseo/plugin.
type PaseoWorkspace = Awaited<
  ReturnType<PluginClientContext["paseo"]["workspaces"]["list"]>
>["entries"][number];

interface Button {
  registration: PluginButtonRegistration;
  id: string;
  /** What the button was last drawn from, so workspace updates that change nothing skip it. */
  key: string;
}

/** A header button ID: lowercase letters, digits and hyphens, starting with a letter. */
function buttonId(scriptName: string, taken: Set<string>): string {
  const slug = scriptName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  const base = `script-${slug || "unnamed"}`;
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  return id;
}

/**
 * One header button per script in the workspace's `paseo.json`: its name with ▶, a spinner while
 * it runs. Pressing it starts the script in the background, with no tab; pressing it while it
 * runs shows its output. Paseo moves buttons that don't fit into the header's overflow menu.
 *
 * Paseo doesn't tell plugins when scripts start and stop, so running state comes from two places:
 * the workspace list as it was fetched, and the plugin server, which follows the runs it starts.
 */
export function addRunButtons(client: PluginClientContext): () => void {
  const workspaces = new Map<string, PaseoWorkspace>();
  /** The latest state the server reported, per workspace and script. */
  const live = new Map<string, Map<string, ScriptState>>();
  const buttons = new Map<string, Map<string, Button>>();
  let closed = false;

  const scriptsOf = (workspace: PaseoWorkspace): ScriptState[] =>
    workspace.scripts.map((script) => live.get(workspace.id)?.get(script.scriptName) ?? script);

  const showOutput = (workspaceId: string, script: ScriptState) => {
    if (!script.terminalId) return;
    client
      .workspaceLayout(workspaceId)
      .open({ panelId: "paseo/terminal", params: { terminalId: script.terminalId } });
  };

  const button = (workspaceId: string, script: ScriptState): PluginButton => {
    const name = script.scriptName;
    if (script.lifecycle === "running") {
      return {
        title: `${name} is running. Show its output`,
        label: name,
        icon: Spinner,
        behavior: { kind: "action", onPress: () => showOutput(workspaceId, script) },
      };
    }
    const failed = script.exitCode !== null && script.exitCode !== 0;
    return {
      title: failed ? `Run ${name} (last run exited ${script.exitCode})` : `Run ${name}`,
      label: name,
      icon: "Play",
      behavior: {
        kind: "action",
        async onPress() {
          await client.rpc(startScriptRpc, { workspaceId, scriptName: name });
        },
      },
    };
  };

  const render = (workspaceId: string) => {
    const workspace = closed ? undefined : workspaces.get(workspaceId);
    const scripts = workspace ? scriptsOf(workspace) : [];
    const existing = buttons.get(workspaceId) ?? new Map<string, Button>();
    const names = new Set(scripts.map((script) => script.scriptName));
    for (const [name, { registration }] of existing) {
      if (names.has(name)) continue;
      registration.remove();
      existing.delete(name);
    }
    const taken = new Set([...existing.values()].map(({ id }) => id));
    for (const script of scripts) {
      const key = JSON.stringify([script.lifecycle, script.exitCode, script.terminalId]);
      const current = existing.get(script.scriptName);
      if (current?.key === key) continue;
      const descriptor = button(workspaceId, script);
      if (current) {
        current.registration.update(descriptor);
        current.key = key;
        continue;
      }
      const id = buttonId(script.scriptName, taken);
      taken.add(id);
      existing.set(script.scriptName, {
        registration: client.addHeaderButton({ id, workspaceId, button: descriptor }),
        id,
        key,
      });
    }
    if (existing.size > 0) buttons.set(workspaceId, existing);
    else buttons.delete(workspaceId);
  };

  const upsert = (workspace: PaseoWorkspace) => {
    workspaces.set(workspace.id, workspace);
    render(workspace.id);
  };

  const unsubscribe = client.paseo.workspaces.subscribe((update) => {
    if (update.kind === "upsert") upsert(update.workspace);
    else {
      workspaces.delete(update.id);
      live.delete(update.id);
      render(update.id);
    }
  });
  let release: (() => Promise<void>) | undefined;
  void client.paseo.workspaces
    .list({ subscribe: {} })
    .then((result) => {
      release = () => result.subscription.release();
      if (closed) void release();
      for (const workspace of result.entries) upsert(workspace);
    })
    .catch((error: unknown) => console.error("run: couldn't list workspaces:", error));

  const stopChanges = client.subscribe(scriptChangesSubscription, {}, ({ workspaceId, scripts }) => {
    live.set(workspaceId, new Map(scripts.map((script) => [script.scriptName, script])));
    render(workspaceId);
  });

  return () => {
    closed = true;
    unsubscribe();
    stopChanges();
    void release?.();
    for (const id of [...buttons.keys()]) render(id);
  };
}

import type {
  PluginButton,
  PluginButtonMenuEntry,
  PluginButtonRegistration,
  PluginClientContext,
} from "@getpaseo/plugin/client";
import { startScriptRpc, stopScriptRpc } from "../shared/run";
import { Spinner } from "./spinner";

// Derived from the SDK the plugin is handed: a client bundle may only import @getpaseo/plugin.
type PaseoWorkspace = Awaited<
  ReturnType<PluginClientContext["paseo"]["workspaces"]["list"]>
>["entries"][number];
type Script = PaseoWorkspace["scripts"][number];

/** The workspace metadata key holding the picked script: `{ script, pickedAt }`. */
const PICK_KEY = "paseo-run-plugin.pick";

interface Pick {
  script: string;
  pickedAt: number;
}

interface Buttons {
  run: PluginButtonRegistration;
  pick: PluginButtonRegistration;
  /** What the buttons were last drawn from; updating a menu closes it, so skip no-op updates. */
  key: string;
}

function pickOf(workspace: PaseoWorkspace): Pick | null {
  const value = workspace.metadata?.[PICK_KEY];
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const { script, pickedAt } = value as Record<string, unknown>;
  return typeof script === "string" && typeof pickedAt === "number" ? { script, pickedAt } : null;
}

/**
 * A split "run" control in every workspace header that has scripts: the default script's name
 * with ▶ (a spinner while it runs), and a chevron menu to run another, which becomes the default.
 * Header buttons have no split mode, so it's two buttons side by side.
 *
 * The default is the script last picked in this workspace, stored in its metadata. A workspace
 * that hasn't picked one takes the latest pick among its project's other workspaces, so a new
 * worktree starts on what you were running; failing that, the first script.
 */
export function addRunButtons(client: PluginClientContext): () => void {
  const workspaces = new Map<string, PaseoWorkspace>();
  const buttons = new Map<string, Buttons>();
  let closed = false;

  const hasScript = (workspace: PaseoWorkspace, name: string) =>
    workspace.scripts.some((script) => script.scriptName === name);

  const defaultScript = (workspace: PaseoWorkspace): Script => {
    let name = pickOf(workspace)?.script;
    if (!name || !hasScript(workspace, name)) {
      let latest: Pick | null = null;
      for (const other of workspaces.values()) {
        const pick = other.projectId === workspace.projectId ? pickOf(other) : null;
        if (pick && hasScript(workspace, pick.script) && (!latest || pick.pickedAt > latest.pickedAt)) {
          latest = pick;
        }
      }
      name = latest?.script;
    }
    return workspace.scripts.find((script) => script.scriptName === name) ?? workspace.scripts[0];
  };

  /** Makes `name` the default; the workspace update carrying the metadata redraws the buttons. */
  const choose = async (workspace: PaseoWorkspace, name: string) => {
    if (pickOf(workspace)?.script === name) return;
    const pick: Pick = { script: name, pickedAt: Date.now() };
    // Redraw now rather than after the round trip.
    upsert({ ...workspace, metadata: { ...workspace.metadata, [PICK_KEY]: { ...pick } } });
    await client.paseo.workspaces.ref(workspace.id).setMetadata({ [PICK_KEY]: { ...pick } });
  };

  const start = async (workspace: PaseoWorkspace, name: string) => {
    await client.rpc(startScriptRpc, { workspaceId: workspace.id, scriptName: name });
  };

  const stop = async (workspace: PaseoWorkspace, name: string) => {
    await client.rpc(stopScriptRpc, { workspaceId: workspace.id, scriptName: name });
  };

  const showOutput = (workspace: PaseoWorkspace, script: Script) => {
    if (!script.terminalId) return;
    client
      .workspaceLayout(workspace.id)
      .open({ panelId: "paseo/terminal", params: { terminalId: script.terminalId } });
  };

  const runButton = (workspace: PaseoWorkspace, script: Script): PluginButton => {
    const name = script.scriptName;
    if (script.lifecycle === "running") {
      return {
        title: `${name} is running. Show its output`,
        label: name,
        icon: Spinner,
        behavior: { kind: "action", onPress: () => showOutput(workspace, script) },
      };
    }
    const failed = script.exitCode !== null && script.exitCode !== 0;
    return {
      title: failed ? `Run ${name} (last run exited ${script.exitCode})` : `Run ${name}`,
      label: name,
      icon: "Play",
      behavior: { kind: "action", onPress: () => start(workspace, name) },
    };
  };

  const pickButton = (workspace: PaseoWorkspace, current: Script): PluginButton => {
    const items: PluginButtonMenuEntry[] = workspace.scripts.map((script) => {
      const name = script.scriptName;
      const running = script.lifecycle === "running";
      return {
        kind: "item",
        id: `run-${name}`,
        title: running ? `${name} (running)` : name,
        icon: running ? "LoaderCircle" : name === current.scriptName ? "Check" : "Play",
        behavior: {
          kind: "action",
          async onPress() {
            await choose(workspace, name);
            if (!running) await start(workspace, name);
          },
        },
      };
    });
    const running = workspace.scripts.filter((script) => script.lifecycle === "running");
    if (current.terminalId || running.length > 0) items.push({ kind: "separator", id: "controls" });
    if (current.terminalId) {
      items.push({
        kind: "item",
        id: "output",
        title: `Show ${current.scriptName} output`,
        icon: "SquareTerminal",
        behavior: { kind: "action", onPress: () => showOutput(workspace, current) },
      });
    }
    for (const script of running) {
      items.push({
        kind: "item",
        id: `stop-${script.scriptName}`,
        title: `Stop ${script.scriptName}`,
        icon: "Square",
        behavior: { kind: "action", onPress: () => stop(workspace, script.scriptName) },
      });
    }
    return { title: "Choose a script to run", icon: "ChevronDown", behavior: { kind: "menu", items } };
  };

  const render = (workspaceId: string) => {
    const workspace = workspaces.get(workspaceId);
    const existing = buttons.get(workspaceId);
    if (!workspace || workspace.scripts.length === 0 || closed) {
      existing?.run.remove();
      existing?.pick.remove();
      buttons.delete(workspaceId);
      return;
    }
    const current = defaultScript(workspace);
    const key = JSON.stringify([
      current.scriptName,
      workspace.scripts.map((s) => [s.scriptName, s.lifecycle, s.exitCode, s.terminalId]),
    ]);
    if (existing?.key === key) return;
    const run = runButton(workspace, current);
    const pick = pickButton(workspace, current);
    if (existing) {
      existing.run.update(run);
      existing.pick.update(pick);
      existing.key = key;
      return;
    }
    // Registration order is left to right: name and ▶ first, then the chevron.
    buttons.set(workspaceId, {
      run: client.addHeaderButton({ id: "run-default", workspaceId, button: run }),
      pick: client.addHeaderButton({ id: "run-pick", workspaceId, button: pick }),
      key,
    });
  };

  const renderProject = (projectId: string) => {
    for (const workspace of workspaces.values()) {
      if (workspace.projectId === projectId) render(workspace.id);
    }
  };

  function upsert(workspace: PaseoWorkspace) {
    const previous = workspaces.get(workspace.id);
    workspaces.set(workspace.id, workspace);
    // A new pick can change the default of the project's workspaces that haven't picked one.
    if (pickOf(previous ?? workspace)?.pickedAt !== pickOf(workspace)?.pickedAt || !previous) {
      renderProject(workspace.projectId);
    } else {
      render(workspace.id);
    }
  }

  const unsubscribe = client.paseo.workspaces.subscribe((update) => {
    if (update.kind === "upsert") upsert(update.workspace);
    else {
      workspaces.delete(update.id);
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

  return () => {
    closed = true;
    unsubscribe();
    void release?.();
    for (const id of [...buttons.keys()]) render(id);
  };
}

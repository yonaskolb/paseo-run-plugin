import type {
  PluginButton,
  PluginButtonRegistration,
  PluginClientContext,
} from "@getpaseo/plugin/client";
import { startScriptRpc } from "../shared/run";
import { Spinner } from "./spinner";

// Derived from the SDK the plugin is handed: a client bundle may only import @getpaseo/plugin.
type PaseoWorkspace = Awaited<
  ReturnType<PluginClientContext["paseo"]["workspaces"]["list"]>
>["entries"][number];
type Script = PaseoWorkspace["scripts"][number];

/** The workspace metadata key holding the last script started: `{ script, pickedAt }`. */
const PICK_KEY = "paseo-run-plugin.pick";

interface Pick {
  script: string;
  pickedAt: number;
}

interface Button {
  registration: PluginButtonRegistration;
  /** What the button was last drawn from, so workspace updates that change nothing skip it. */
  key: string;
}

function pickOf(workspace: PaseoWorkspace): Pick | null {
  const value = workspace.metadata?.[PICK_KEY];
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const { script, pickedAt } = value as Record<string, unknown>;
  return typeof script === "string" && typeof pickedAt === "number" ? { script, pickedAt } : null;
}

const isRunning = (script: Script) => script.lifecycle === "running";

/**
 * A run button in every workspace header that has scripts: the default script's name with ▶,
 * a spinner while it runs. Pressing it starts the script in the background, with no tab.
 *
 * The default is whichever script last started in the workspace, however it was started (this
 * button, Paseo's own Scripts menu, the CLI, an agent), stored in the workspace's metadata. Starts
 * are seen while a client with this plugin is open. A workspace with none yet takes the latest
 * start among its project's other workspaces, so a new worktree starts on what you were running;
 * failing that, its first script.
 */
export function addRunButtons(client: PluginClientContext): () => void {
  const workspaces = new Map<string, PaseoWorkspace>();
  const buttons = new Map<string, Button>();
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

  /** Records `name` as the workspace's last-started script. */
  const follow = (workspace: PaseoWorkspace, name: string) => {
    const pick: Pick = { script: name, pickedAt: Date.now() };
    // Redraw now rather than after the round trip; the update that comes back changes nothing.
    upsert({ ...workspace, metadata: { ...workspace.metadata, [PICK_KEY]: { ...pick } } });
    client.paseo.workspaces
      .ref(workspace.id)
      .setMetadata({ [PICK_KEY]: { ...pick } })
      .catch((error: unknown) => console.error(`run: couldn't save ${name} as the default:`, error));
  };

  /** The script that just started in `workspace`, if one did. */
  const justStarted = (workspace: PaseoWorkspace, previous: PaseoWorkspace | undefined) => {
    if (!previous) {
      // First sight, as the app opens: a lone running script is the one last started.
      const running = workspace.scripts.filter(isRunning);
      const only = running.length === 1 ? running[0].scriptName : undefined;
      return only !== pickOf(workspace)?.script ? only : undefined;
    }
    const wasRunning = new Set(previous.scripts.filter(isRunning).map((s) => s.scriptName));
    return workspace.scripts.filter((s) => isRunning(s) && !wasRunning.has(s.scriptName)).pop()
      ?.scriptName;
  };

  const showOutput = (workspace: PaseoWorkspace, script: Script) => {
    if (!script.terminalId) return;
    client
      .workspaceLayout(workspace.id)
      .open({ panelId: "paseo/terminal", params: { terminalId: script.terminalId } });
  };

  const button = (workspace: PaseoWorkspace, script: Script): PluginButton => {
    const name = script.scriptName;
    if (isRunning(script)) {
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
      behavior: {
        kind: "action",
        async onPress() {
          await client.rpc(startScriptRpc, { workspaceId: workspace.id, scriptName: name });
        },
      },
    };
  };

  const render = (workspaceId: string) => {
    const workspace = workspaces.get(workspaceId);
    const existing = buttons.get(workspaceId);
    if (!workspace || workspace.scripts.length === 0 || closed) {
      existing?.registration.remove();
      buttons.delete(workspaceId);
      return;
    }
    const script = defaultScript(workspace);
    const key = JSON.stringify([script.scriptName, script.lifecycle, script.exitCode, script.terminalId]);
    if (existing?.key === key) return;
    const descriptor = button(workspace, script);
    if (existing) {
      existing.registration.update(descriptor);
      existing.key = key;
    } else {
      buttons.set(workspaceId, {
        registration: client.addHeaderButton({ id: "run", workspaceId, button: descriptor }),
        key,
      });
    }
  };

  function upsert(workspace: PaseoWorkspace) {
    const previous = workspaces.get(workspace.id);
    workspaces.set(workspace.id, workspace);
    const started = justStarted(workspace, previous);
    if (started) return follow(workspace, started);
    // A new pick can change the default of the project's workspaces that haven't started one.
    if (!previous || pickOf(previous)?.pickedAt !== pickOf(workspace)?.pickedAt) {
      for (const other of workspaces.values()) {
        if (other.projectId === workspace.projectId) render(other.id);
      }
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

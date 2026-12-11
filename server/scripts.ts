/// <reference types="node" />
import { execCommand } from "@getpaseo/plugin/server";
import type { ScriptState } from "../shared/run";

// The daemon's PATH may not have the CLI on it (a desktop-managed daemon starts from the app), so
// fall back to the copy bundled with Paseo.app.
const CLI_CANDIDATES = ["paseo", "/Applications/Paseo.app/Contents/Resources/bin/paseo"];
const POLL_INTERVAL_MS = 1500;

async function paseo(args: string[], failure: string): Promise<string> {
  let lastError: unknown;
  for (const command of CLI_CANDIDATES) {
    try {
      const { stdout } = await execCommand(command, args, { timeout: 30_000 });
      return stdout;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        lastError = error;
        continue;
      }
      throw new Error(describe(error, failure));
    }
  }
  throw new Error(describe(lastError, "Couldn't find the paseo CLI"));
}

function describe(error: unknown, fallback: string): string {
  const stderr = (error as { stderr?: string }).stderr?.trim();
  const message = stderr || (error instanceof Error ? error.message : "");
  return message ? `${fallback}: ${message}` : fallback;
}

/**
 * Starts a script through `paseo script start`, the same supervised launcher as the app's Scripts
 * menu: its terminal can be opened later, and the app adds no tab for it (it only does that for
 * scripts started from its own menu).
 */
export async function startScript(workspaceId: string, scriptName: string) {
  await paseo(
    ["script", "start", scriptName, "--workspace", workspaceId, "--json"],
    `Couldn't start ${scriptName}`,
  );
}

export async function listScripts(workspaceId: string): Promise<ScriptState[]> {
  const stdout = await paseo(
    ["script", "ls", "--workspace", workspaceId, "--json"],
    "Couldn't list scripts",
  );
  return (JSON.parse(stdout) as ScriptState[]).map(
    ({ scriptName, lifecycle, exitCode, terminalId }) => ({
      scriptName,
      lifecycle,
      exitCode,
      terminalId,
    }),
  );
}

type Listener = (workspaceId: string, scripts: ScriptState[]) => void;

/**
 * Follows a workspace's scripts after this plugin starts one, until none is running, telling
 * listeners each time they change. One loop per workspace, however many runs it has.
 */
export class ScriptWatcher {
  private readonly listeners = new Set<Listener>();
  private readonly watching = new Set<string>();
  private closed = false;

  listen(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  watch(workspaceId: string) {
    if (this.watching.has(workspaceId) || this.closed) return;
    this.watching.add(workspaceId);
    void this.follow(workspaceId).finally(() => this.watching.delete(workspaceId));
  }

  close() {
    this.closed = true;
    this.listeners.clear();
  }

  private async follow(workspaceId: string) {
    let last = "";
    while (!this.closed) {
      let scripts: ScriptState[];
      try {
        scripts = await listScripts(workspaceId);
      } catch (error) {
        console.error(error);
        return;
      }
      const key = JSON.stringify(scripts);
      if (key !== last) {
        last = key;
        this.listeners.forEach((listener) => listener(workspaceId, scripts));
      }
      if (!scripts.some((script) => script.lifecycle === "running")) return;
      await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
    }
  }
}

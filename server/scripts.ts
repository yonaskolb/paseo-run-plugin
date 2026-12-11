/// <reference types="node" />
import { execCommand } from "@getpaseo/plugin/server";

// The daemon's PATH may not have the CLI on it (a desktop-managed daemon starts from the app), so
// fall back to the copy bundled with Paseo.app.
const CLI_CANDIDATES = ["paseo", "/Applications/Paseo.app/Contents/Resources/bin/paseo"];

/**
 * Starts and stops scripts through `paseo script`, the same supervised launcher as the app's
 * Scripts menu: the run shows there, its terminal can be opened later, and the app adds no tab
 * for it (it only does that for scripts started from its own menu).
 */
export async function paseoScript(verb: "start" | "stop", workspaceId: string, scriptName: string) {
  const args = ["script", verb, scriptName, "--workspace", workspaceId, "--json"];
  let lastError: unknown;
  for (const command of CLI_CANDIDATES) {
    try {
      await execCommand(command, args, { timeout: 30_000 });
      return;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        lastError = error;
        continue;
      }
      throw new Error(describe(error, `Couldn't ${verb} ${scriptName}`));
    }
  }
  throw new Error(describe(lastError, "Couldn't find the paseo CLI"));
}

function describe(error: unknown, fallback: string): string {
  const stderr = (error as { stderr?: string }).stderr?.trim();
  const message = stderr || (error instanceof Error ? error.message : "");
  return message ? `${fallback}: ${message}` : fallback;
}

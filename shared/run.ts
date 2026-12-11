import { defineRpc, defineSubscription } from "@getpaseo/plugin";
import { z } from "zod";

/** Starts a workspace script in the background: Paseo supervises it, and no tab opens. */
export const startScriptRpc = defineRpc({
  name: "script.start",
  input: z.object({ workspaceId: z.string(), scriptName: z.string() }),
  output: z.object({}),
});

export const scriptState = z.object({
  scriptName: z.string(),
  lifecycle: z.enum(["running", "stopped"]),
  exitCode: z.number().nullable(),
  terminalId: z.string().nullable(),
});
export type ScriptState = z.infer<typeof scriptState>;

/**
 * A workspace's scripts as they change, for the runs this plugin started. Paseo sends script
 * changes to its app in an event plugins can't read, so the server watches its own runs instead.
 */
export const scriptChangesSubscription = defineSubscription({
  name: "script.changes",
  input: z.object({}),
  event: z.object({ workspaceId: z.string(), scripts: z.array(scriptState) }),
});

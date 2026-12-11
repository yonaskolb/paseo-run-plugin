import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

const scriptTarget = z.object({ workspaceId: z.string(), scriptName: z.string() });

/** Starts a workspace script in the background: Paseo supervises it, and no tab opens. */
export const startScriptRpc = defineRpc({
  name: "script.start",
  input: scriptTarget,
  output: z.object({}),
});

export const stopScriptRpc = defineRpc({
  name: "script.stop",
  input: scriptTarget,
  output: z.object({}),
});

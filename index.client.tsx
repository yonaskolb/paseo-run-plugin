import type { PluginClientContext } from "@getpaseo/plugin/client";
import { addRunButtons } from "./client/run-buttons";

export default function contribute(client: PluginClientContext) {
  return addRunButtons(client);
}

import type { PluginClientContext } from "@getpaseo/plugin/client";
import { addRunButtons } from "./client/run-button";

export default function contribute(client: PluginClientContext) {
  return addRunButtons(client);
}

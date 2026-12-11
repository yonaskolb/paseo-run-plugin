import type { PluginButtonIconProps } from "@getpaseo/plugin/client";
import { ActivityIndicator, View } from "react-native";

/** The run button's icon while its script runs. "small" is about 20pt, so scale it to the slot. */
export function Spinner({ size, color }: PluginButtonIconProps) {
  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <ActivityIndicator size="small" color={color} style={{ transform: [{ scale: size / 20 }] }} />
    </View>
  );
}

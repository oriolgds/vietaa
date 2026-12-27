/**
 * Resolves a Capacitor plugin proxy across bridge flavors.
 *
 * The native bridge injected into the WebView exposes ready-made proxies at
 * `Capacitor.Plugins.<name>` (with `PluginHeaders`), while environments that
 * load `@capacitor/core` provide `Capacitor.registerPlugin(name)` instead.
 */
export function capacitorPlugin(name, capacitor = globalThis.Capacitor) {
  if (!capacitor) return null;
  if (typeof capacitor.registerPlugin === "function") {
    const plugin = capacitor.registerPlugin(name);
    if (plugin) return plugin;
  }
  const plugins = capacitor.Plugins;
  if (plugins && typeof plugins === "object") return plugins[name] ?? null;
  return null;
}

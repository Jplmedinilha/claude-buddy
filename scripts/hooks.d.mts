// Tipos de scripts/hooks.mjs, usado também pelo processo principal do app.
type Settings = Record<string, unknown>

export declare const EVENTS: string[]
export declare function hookCommand(scriptPath: string, configDir?: string): string
export declare function removeHooks(settings: Settings): Settings
export declare function hasHooks(settings: Settings): boolean
export declare function ourCommands(settings: Settings): string[]
export declare function mergeHooks(settings: Settings, command: string): Settings
export declare function upgradeHooks(settings: Settings): Settings
export declare function updateSettingsFile(
  file: string,
  transform: (settings: Settings) => Settings
): { changed: boolean; backup: string | null }
export declare function defaultConfigDir(): string
export declare function settingsPath(configDir?: string): string

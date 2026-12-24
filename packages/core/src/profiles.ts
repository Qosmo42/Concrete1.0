import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { parseJsonc } from './discovery.js';
import type { McpProfile } from './types.js';

export function getBackupPath(configPath: string): string {
  return `${configPath}.mcpxray.bak`;
}

export function getDefaultProfilesPath(homeDir = homedir()): string {
  return join(homeDir, '.mcpxray', 'profiles.json');
}

/**
 * Safely enables or disables an MCP server in a JSON/JSONC config file.
 * Creates a backup snapshot before modifying and moves entries losslessly between
 * `mcpServers` <-> `_disabled_mcpServers` (or `servers` <-> `_disabled_servers`).
 */
export function toggleServerInConfig(
  configPath: string,
  serverName: string,
  enable: boolean,
  configKey: 'mcpServers' | 'servers' = 'mcpServers',
): { changed: boolean; backupPath: string } {
  if (!existsSync(configPath)) {
    throw new Error(`Config file not found: ${configPath}`);
  }

  const raw = readFileSync(configPath, 'utf8');
  const parsed = parseJsonc(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`Config file is not a valid JSON object: ${configPath}`);
  }

  const root = parsed as Record<string, unknown>;
  const activeKey =
    root[configKey] && typeof root[configKey] === 'object'
      ? configKey
      : root.mcpServers
        ? 'mcpServers'
        : root.servers
          ? 'servers'
          : configKey;
  const disabledKey = `_disabled_${activeKey}`;

  const activeMap =
    root[activeKey] && typeof root[activeKey] === 'object' && !Array.isArray(root[activeKey])
      ? { ...(root[activeKey] as Record<string, unknown>) }
      : {};
  const disabledMap =
    root[disabledKey] &&
    typeof root[disabledKey] === 'object' &&
    !Array.isArray(root[disabledKey])
      ? { ...(root[disabledKey] as Record<string, unknown>) }
      : {};

  let changed = false;

  if (enable) {
    if (serverName in disabledMap) {
      activeMap[serverName] = disabledMap[serverName];
      delete disabledMap[serverName];
      changed = true;
    } else if (
      serverName in activeMap &&
      activeMap[serverName] &&
      typeof activeMap[serverName] === 'object'
    ) {
      const entry = { ...(activeMap[serverName] as Record<string, unknown>) };
      if (entry.disabled === true || entry.enabled === false) {
        delete entry.disabled;
        delete entry.enabled;
        activeMap[serverName] = entry;
        changed = true;
      }
    }
  } else {
    if (serverName in activeMap) {
      disabledMap[serverName] = activeMap[serverName];
      delete activeMap[serverName];
      changed = true;
    }
  }

  const backupPath = getBackupPath(configPath);
  if (!changed) {
    return { changed: false, backupPath };
  }

  copyFileSync(configPath, backupPath);

  root[activeKey] = activeMap;
  if (Object.keys(disabledMap).length > 0) {
    root[disabledKey] = disabledMap;
  } else {
    delete root[disabledKey];
  }

  writeFileSync(configPath, `${JSON.stringify(root, null, 2)}\n`, 'utf8');
  return { changed: true, backupPath };
}

export function restoreConfigBackup(configPath: string): boolean {
  const backupPath = getBackupPath(configPath);
  if (!existsSync(backupPath)) {
    return false;
  }
  copyFileSync(backupPath, configPath);
  return true;
}

export function loadProfiles(profilesPath = getDefaultProfilesPath()): McpProfile[] {
  if (!existsSync(profilesPath)) {
    return [];
  }
  try {
    const parsed = JSON.parse(readFileSync(profilesPath, 'utf8')) as unknown;
    return Array.isArray(parsed) ? (parsed as McpProfile[]) : [];
  } catch {
    return [];
  }
}

export function saveProfile(
  profile: McpProfile,
  profilesPath = getDefaultProfilesPath(),
): McpProfile[] {
  const existing = loadProfiles(profilesPath);
  const idx = existing.findIndex(
    (p) => p.name.toLowerCase() === profile.name.toLowerCase(),
  );
  if (idx >= 0) {
    existing[idx] = profile;
  } else {
    existing.push(profile);
  }
  mkdirSync(dirname(profilesPath), { recursive: true });
  writeFileSync(profilesPath, `${JSON.stringify(existing, null, 2)}\n`, 'utf8');
  return existing;
}

export function applyProfile(profile: McpProfile): {
  updatedConfigs: string[];
  errors: Array<{ configPath: string; error: string }>;
} {
  const updatedConfigs: string[] = [];
  const errors: Array<{ configPath: string; error: string }> = [];

  for (const [configPath, disabledNames] of Object.entries(profile.disabledByConfig)) {
    if (!existsSync(configPath)) continue;
    try {
      const raw = readFileSync(configPath, 'utf8');
      const root = parseJsonc(raw) as Record<string, unknown>;
      const activeKey: 'mcpServers' | 'servers' = root.servers ? 'servers' : 'mcpServers';
      const disabledKey = `_disabled_${activeKey}`;
      const allNames = new Set<string>([
        ...Object.keys((root[activeKey] as Record<string, unknown>) ?? {}),
        ...Object.keys((root[disabledKey] as Record<string, unknown>) ?? {}),
      ]);
      const disabledSet = new Set(disabledNames);

      let anyChanged = false;
      for (const name of allNames) {
        const res = toggleServerInConfig(
          configPath,
          name,
          !disabledSet.has(name),
          activeKey,
        );
        if (res.changed) anyChanged = true;
      }
      if (anyChanged) updatedConfigs.push(configPath);
    } catch (err) {
      errors.push({
        configPath,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return { updatedConfigs, errors };
}

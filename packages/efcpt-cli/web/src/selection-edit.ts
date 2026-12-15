import { getEntries, setSelected, type ConfigEntry, type ConfigSection } from '../../src/config/selection';
import type { EfcptConfig, EngineObject } from '../../src/server/api';
import type { ObjectType } from '../../src/engine/contract';

export const typeTitles: Record<ObjectType, string> = {
  table: 'Tables',
  view: 'Views',
  storedProcedure: 'Stored procedures',
  function: 'Functions',
};

export const typeSingular: Record<ObjectType, string> = {
  table: 'table',
  view: 'view',
  storedProcedure: 'stored procedure',
  function: 'function',
};

export const objectTypes = Object.keys(typeTitles) as ObjectType[];

export function setMany(
  config: EfcptConfig,
  section: ConfigSection,
  names: string[],
  selected: boolean,
): EfcptConfig {
  const next = structuredClone(config);
  for (const name of names) setSelected(next, section, name, selected);
  return next;
}

export function entryFor(config: EfcptConfig, section: ConfigSection, name: string): ConfigEntry | undefined {
  return getEntries(config, section).find((e) => e.name === name && !e.exclusionWildcard);
}

export function excludedColumns(config: EfcptConfig, section: ConfigSection, name: string): Set<string> {
  return new Set((entryFor(config, section, name)?.['excludedColumns'] as string[] | undefined) ?? []);
}

export function toggleColumn(
  config: EfcptConfig,
  section: ConfigSection,
  name: string,
  column: string,
  excluded: boolean,
): EfcptConfig {
  const next = structuredClone(config);
  const entries = [...getEntries(next, section)];
  let entry = entries.find((e) => e.name === name && !e.exclusionWildcard);
  if (!entry) {
    // Only reachable for generated objects, where a plain { name } entry changes nothing
    entry = { name };
    entries.push(entry);
  }
  const columns = new Set((entry['excludedColumns'] as string[] | undefined) ?? []);
  if (excluded) columns.add(column);
  else columns.delete(column);
  if (columns.size) entry['excludedColumns'] = [...columns];
  else delete entry['excludedColumns'];
  (next as Record<string, unknown>)[section] = entries;
  return next;
}

export function setEntries(config: EfcptConfig, section: ConfigSection, entries: ConfigEntry[]): EfcptConfig {
  const next = structuredClone(config);
  (next as Record<string, unknown>)[section] = entries;
  return next;
}

/** `[schema].[name]`, or the bare name for databases without schemas. */
export function qualifiedName(object: EngineObject): string {
  return object.schema ? `[${object.schema}].[${object.name}]` : object.name;
}

/**
 * EF Core 8 and 9 have no type mapping for SQL Server's json type, so efcpt maps those columns to string
 * (efcpt-cli fork change, see PatchedSqlServerDatabaseModelFactory).
 */
export function mapsJsonToString(
  storeType: string | undefined,
  efVersion: number | undefined,
  databaseType: string | undefined,
): boolean {
  return (
    databaseType === 'SQLServer' &&
    storeType?.toLowerCase() === 'json' &&
    efVersion !== undefined &&
    efVersion < 10
  );
}

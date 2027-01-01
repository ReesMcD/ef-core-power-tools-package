import { useState } from 'react';
import { DatabaseIcon, EyeIcon, EyeOffIcon, FileJsonIcon, KeyRoundIcon, SearchIcon } from 'lucide-react';
import type { SessionInfo } from '../../../src/server/api';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Separator } from '@/components/ui/separator';

const providers: [string, string][] = [
  ['', 'Detect from connection string'],
  ['mssql', 'SQL Server'],
  ['postgres', 'PostgreSQL'],
  ['sqlite', 'SQLite'],
  ['mysql', 'MySQL'],
  ['oracle', 'Oracle'],
  ['firebird', 'Firebird'],
  ['snowflake', 'Snowflake'],
];

function ErrorText(props: { error?: string }) {
  if (!props.error) return null;
  return (
    <p role="alert" className="text-destructive font-mono text-xs whitespace-pre-wrap">
      {props.error}
    </p>
  );
}

export function ConnectionPanel(props: {
  session: SessionInfo;
  busy: boolean;
  error?: string;
  onConnect(connection: string, provider: string): void;
  onUseSecret(key: string): void;
  onCancel?: () => void;
}) {
  const [connection, setConnection] = useState('');
  const [provider, setProvider] = useState(props.session.provider ?? '');
  const [show, setShow] = useState(false);

  return (
    <Card className="w-full max-w-xl shrink-0">
      <CardHeader>
        <h2 className="flex items-center gap-2 text-base leading-snug font-medium">
          <DatabaseIcon className="size-4" aria-hidden />
          Database connection
        </h2>
        <CardDescription className="text-pretty">
          {props.session.connection
            ? `Currently from ${props.session.connection.source}.`
            : 'No connection string was found for this config.'}{' '}
          A connection entered here is kept in memory only and never written to disk.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {props.session.connectionChoices.length > 0 && (
          <>
            <div className="flex flex-col gap-2">
              <p className="text-[13px] text-pretty">
                This project&apos;s user secrets have these connection strings. Pick one and it is used from
                now on (the config records which one; the secret stays in your user secrets).
              </p>
              <ul className="flex flex-wrap gap-2">
                {props.session.connectionChoices.map((key) => (
                  <li key={key}>
                    <Button variant="outline" disabled={props.busy} onClick={() => props.onUseSecret(key)}>
                      <KeyRoundIcon data-icon="inline-start" />
                      Use {key}
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
            <div className="text-muted-foreground flex items-center gap-3 text-xs">
              <Separator className="flex-1" />
              or enter one
              <Separator className="flex-1" />
            </div>
          </>
        )}
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (connection.trim()) props.onConnect(connection, provider);
          }}
        >
          <Field>
            <FieldLabel htmlFor="connection">Connection string, or path to a .dacpac</FieldLabel>
            <InputGroup>
              <InputGroupInput
                id="connection"
                className="font-mono text-[13px]"
                type={show ? 'text' : 'password'}
                autoComplete="off"
                spellCheck={false}
                value={connection}
                placeholder="Server=.;Database=Sales;Trusted_Connection=True;Encrypt=false"
                onChange={(e) => setConnection(e.target.value)}
              />
              <InputGroupAddon align="inline-end">
                <InputGroupButton
                  size="icon-xs"
                  aria-label={show ? 'Hide connection string' : 'Show connection string'}
                  onClick={() => setShow(!show)}
                >
                  {show ? <EyeOffIcon /> : <EyeIcon />}
                </InputGroupButton>
              </InputGroupAddon>
            </InputGroup>
          </Field>
          <Field>
            <FieldLabel htmlFor="provider">Provider</FieldLabel>
            <NativeSelect
              id="provider"
              className="w-full"
              value={provider}
              onChange={(e) => setProvider(e.target.value)}
            >
              {providers.map(([value, label]) => (
                <NativeSelectOption key={value} value={value}>
                  {label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
          <ErrorText error={props.error} />
          <div className="flex gap-2">
            <Button type="submit" disabled={props.busy || !connection.trim()}>
              {props.busy ? 'Connecting…' : 'Connect'}
            </Button>
            {props.onCancel && (
              <Button type="button" variant="ghost" onClick={props.onCancel}>
                Cancel
              </Button>
            )}
          </div>
        </form>
        <Collapsible>
          <CollapsibleTrigger className="text-muted-foreground hover:text-foreground text-[13px] underline-offset-4 hover:underline">
            Don&apos;t want to type it every time?
          </CollapsibleTrigger>
          <CollapsibleContent>
            <div className="mt-2 flex flex-col gap-2 text-[13px]">
              <p className="text-pretty">
                Add an <code className="font-mono text-xs">efcpt-cli</code> section to the config that says
                where to read the connection string. The secret itself stays out of the file:
              </p>
              <pre className="bg-muted overflow-x-auto rounded-md p-3 font-mono text-xs">{`"efcpt-cli": {
  "connection": { "env": "MY_DB_CONNECTION" }
  // or { "user-secrets": "ConnectionStrings:MyDb" }
  // or { "appsettings": "appsettings.Development.json", "key": "ConnectionStrings:MyDb" }
}`}</pre>
            </div>
          </CollapsibleContent>
        </Collapsible>
      </CardContent>
    </Card>
  );
}

const showHiddenKey = 'efcpt.showHiddenConfigs';

function readShowHidden(): boolean {
  try {
    return window.localStorage.getItem(showHiddenKey) === '1';
  } catch {
    return false;
  }
}

function writeShowHidden(value: boolean) {
  try {
    window.localStorage.setItem(showHiddenKey, value ? '1' : '0');
  } catch {
    // Private windows can refuse storage; the choice then lasts for this page only
  }
}

function splitPath(config: string): { folder: string; file: string } {
  const normalized = config.replace(/\\/g, '/');
  const slash = normalized.lastIndexOf('/');
  return slash < 0
    ? { folder: '', file: normalized }
    : { folder: normalized.slice(0, slash), file: normalized.slice(slash + 1) };
}

const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' }).compare;

/** The configs to choose from, grouped by folder, with a filter and the hidden-folder toggle. */
function ConfigList(props: { session: SessionInfo; busy: boolean; onSelect(path: string): void }) {
  const [query, setQuery] = useState('');
  const [showHidden, setShowHidden] = useState(readShowHidden);
  const hidden = props.session.hiddenConfigs ?? [];
  // Configs at the top of the project first, those in hidden folders last, then by folder, with numbers in order (Area2 before Area10)
  const all = (showHidden ? [...props.session.configs, ...hidden] : [...props.session.configs]).sort(
    (a, b) => {
      const pa = splitPath(a);
      const pb = splitPath(b);
      if (!pa.folder !== !pb.folder) return pa.folder ? 1 : -1;
      const ha = hidden.includes(a);
      if (ha !== hidden.includes(b)) return ha ? 1 : -1;
      return byName(pa.folder, pb.folder) || byName(pa.file, pb.file);
    },
  );
  const q = query.trim().toLowerCase();
  const shown = q ? all.filter((c) => c.toLowerCase().replace(/\\/g, '/').includes(q)) : all;

  const groups = new Map<string, string[]>();
  for (const config of shown) {
    const { folder } = splitPath(config);
    groups.set(folder, [...(groups.get(folder) ?? []), config]);
  }

  return (
    <div className="flex flex-col gap-2">
      {all.length > 5 && (
        <InputGroup>
          <InputGroupAddon>
            <SearchIcon />
          </InputGroupAddon>
          <InputGroupInput
            type="search"
            autoFocus
            placeholder="Filter configs"
            aria-label="Filter configs"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && shown.length === 1) props.onSelect(shown[0]!);
              if (e.key === 'Escape') setQuery('');
            }}
          />
          <InputGroupAddon align="inline-end" className="text-muted-foreground text-xs tabular-nums">
            {shown.length}/{all.length}
          </InputGroupAddon>
        </InputGroup>
      )}
      {shown.length > 0 ? (
        <div className="max-h-[min(55dvh,28rem)] overflow-y-auto overscroll-contain rounded-lg border">
          {[...groups].map(([folder, configs]) => (
            <section key={folder || '.'}>
              {(groups.size > 1 || folder) && (
                <h3
                  className="bg-muted/95 text-muted-foreground sticky top-0 truncate border-b px-3 py-1 font-mono text-[11px] backdrop-blur"
                  title={folder || 'project folder'}
                >
                  {folder || 'project folder'}
                </h3>
              )}
              <ul>
                {configs.map((config) => {
                  const { file } = splitPath(config);
                  return (
                    <li key={config} className="border-b last:border-b-0">
                      <button
                        type="button"
                        aria-label={config}
                        title={config}
                        disabled={props.busy}
                        onClick={() => props.onSelect(config)}
                        className="hover:bg-muted focus-visible:bg-muted flex w-full items-center gap-2 px-3 py-2 text-left outline-none disabled:opacity-50"
                      >
                        <FileJsonIcon className="text-muted-foreground size-4 shrink-0" aria-hidden />
                        <span className="min-w-0 flex-1 truncate font-mono text-[13px]">{file}</span>
                        {/^efpt\./i.test(file) && (
                          <span className="text-muted-foreground shrink-0 text-[11px]">Visual Studio</span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        <p className="text-muted-foreground rounded-lg border px-3 py-6 text-center text-[13px]">
          No config matches &ldquo;{query}&rdquo;.
        </p>
      )}
      {hidden.length > 0 && (
        <label className="text-muted-foreground flex items-center gap-2 text-[13px]">
          <Checkbox
            checked={showHidden}
            onCheckedChange={(checked) => {
              setShowHidden(checked === true);
              writeShowHidden(checked === true);
            }}
          />
          <span>
            Show {hidden.length} {hidden.length === 1 ? 'config' : 'configs'} in hidden folders (like{' '}
            <code className="font-mono text-xs">{hiddenRoot(hidden)}</code>)
          </span>
        </label>
      )}
    </div>
  );
}

/** The first folder of the hidden configs, such as .claude, for the toggle's label. */
function hiddenRoot(hidden: string[]): string {
  const part = hidden[0]!.split(/[\\/]/).find((p) => p.startsWith('.'));
  return part ?? '.folders';
}

export function ConfigPicker(props: {
  session: SessionInfo;
  busy: boolean;
  error?: string;
  onSelect(path: string): void;
  onCancel?: () => void;
}) {
  const hasConfigs = props.session.configs.length + (props.session.hiddenConfigs?.length ?? 0) > 0;
  const [newPath, setNewPath] = useState(hasConfigs ? '' : 'efcpt-config.json');
  return (
    <Card className="w-full max-w-2xl shrink-0">
      <CardHeader>
        <h2 className="text-base leading-snug font-medium">Choose a config</h2>
        <CardDescription className="text-pretty">
          {hasConfigs
            ? 'Pick the config to work on. A Visual Studio extension config (efpt.*.config.json) is used as it is, so the extension and efcpt share it.'
            : 'No efcpt config was found in this project yet.'}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {hasConfigs && <ConfigList session={props.session} busy={props.busy} onSelect={props.onSelect} />}
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (newPath.trim().endsWith('.json')) props.onSelect(newPath.trim());
          }}
        >
          <Field>
            <FieldLabel htmlFor="new-config">Create a new config (path relative to the project)</FieldLabel>
            <div className="flex gap-2">
              <Input
                id="new-config"
                className="font-mono text-[13px]"
                value={newPath}
                placeholder="Data/Sales/efcpt-config.json"
                onChange={(e) => setNewPath(e.target.value)}
              />
              <Button
                type="submit"
                variant="outline"
                disabled={props.busy || !newPath.trim().endsWith('.json')}
              >
                Create
              </Button>
            </div>
            <FieldDescription>
              It is created right away from efcpt&apos;s defaults, with this project&apos;s namespace.
            </FieldDescription>
          </Field>
        </form>
        <ErrorText error={props.error} />
        {props.onCancel && (
          <div>
            <Button variant="ghost" onClick={props.onCancel}>
              Cancel
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

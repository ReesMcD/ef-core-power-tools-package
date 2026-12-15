import { useState } from 'react';
import { DatabaseIcon, EyeIcon, EyeOffIcon, FileJsonIcon, KeyRoundIcon } from 'lucide-react';
import type { SessionInfo } from '../../../src/server/api';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card';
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
    <Card className="w-full max-w-xl">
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

export function ConfigPicker(props: {
  session: SessionInfo;
  busy: boolean;
  error?: string;
  onSelect(path: string): void;
  onCancel?: () => void;
}) {
  const [newPath, setNewPath] = useState(props.session.configs.length ? '' : 'efcpt-config.json');
  return (
    <Card className="w-full max-w-xl">
      <CardHeader>
        <h2 className="text-base leading-snug font-medium">Choose a config</h2>
        <CardDescription className="text-pretty">
          {props.session.configs.length > 0
            ? 'Pick the config to work on. A Visual Studio extension config (efpt.*.config.json) is used as it is, so the extension and efcpt share it.'
            : 'No efcpt config was found in this project yet.'}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {props.session.configs.length > 0 && (
          <ul className="flex flex-col gap-1">
            {props.session.configs.map((config) => (
              <li key={config}>
                <Button
                  variant="outline"
                  className="w-full justify-start font-mono text-[13px]"
                  disabled={props.busy}
                  onClick={() => props.onSelect(config)}
                >
                  <FileJsonIcon data-icon="inline-start" />
                  {config}
                </Button>
              </li>
            ))}
          </ul>
        )}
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

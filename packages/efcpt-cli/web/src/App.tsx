import { useCallback, useEffect, useState } from 'react';
import { CircleAlertIcon, DatabaseIcon, RefreshCwIcon } from 'lucide-react';
import type { EfcptConfig, ObjectsResponse, SessionInfo } from '../../src/server/api';
import { api, ApiRequestError } from './api';
import { Inspector } from './components/Inspector';
import { ObjectNavigator, type Inspected } from './components/ObjectNavigator';
import { ConfigPicker, ConnectionPanel } from './components/Panels';
import { LastRun, Summary, Warnings, type RunState } from './components/RunPanel';
import { SettingsForm } from './components/SettingsForm';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Separator } from '@/components/ui/separator';
import { Spinner } from '@/components/ui/spinner';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { toast } from '@/components/ui/toast';
import { objectTypes } from './selection-edit';

function describe(error: unknown): string {
  if (error instanceof ApiRequestError) {
    return [error.message, ...error.details].join('\n');
  }
  return error instanceof Error ? error.message : String(error);
}

function fileName(file: string): string {
  return file.replace(/\\/g, '/').split('/').pop() ?? file;
}

export function App() {
  const [session, setSession] = useState<SessionInfo>();
  const [config, setConfig] = useState<EfcptConfig>({});
  const [saved, setSaved] = useState<string>('{}');
  const [objects, setObjects] = useState<ObjectsResponse>();
  const [objectsError, setObjectsError] = useState<string>();
  const [tab, setTab] = useState<'objects' | 'settings'>('objects');
  const [inspected, setInspected] = useState<Inspected>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [editConnection, setEditConnection] = useState(false);
  const [picking, setPicking] = useState(false);
  /** What the last save couldn't store (a Visual Studio extension config has no place for some options). */
  const [notSaved, setNotSaved] = useState<string[]>([]);
  const [run, setRun] = useState<RunState>({ running: false, log: [] });

  const dirty = JSON.stringify(config) !== saved;

  const loadConfig = useCallback(async () => {
    const response = await api.config();
    setConfig(response.config);
    setSaved(JSON.stringify(response.config));
  }, []);

  const loadObjects = useCallback(async (refresh = false) => {
    setObjectsError(undefined);
    try {
      setObjects(await api.objects(refresh));
    } catch (e) {
      setObjects(undefined);
      setObjectsError(describe(e));
    }
  }, []);

  const loadSession = useCallback(
    async (info: SessionInfo) => {
      setSession(info);
      setObjects(undefined);
      setInspected(undefined);
      setNotSaved([]);
      setRun({ running: false, log: [] });
      if (!info.configPath) return;
      await loadConfig();
      if (info.connection) await loadObjects();
    },
    [loadConfig, loadObjects],
  );

  useEffect(() => {
    api.session().then(loadSession, (e: unknown) => setError(describe(e)));
  }, [loadSession]);

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (dirty) event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  // Start on the first kind of object the database has; drop an inspected object that is gone after a reload
  useEffect(() => {
    if (!objects) return;
    const exists =
      inspected &&
      (inspected.displayName
        ? objects.objects.some((o) => o.type === inspected.type && o.displayName === inspected.displayName)
        : objects.objects.some((o) => o.type === inspected.type));
    if (!exists) {
      const type = objectTypes.find((t) => objects.objects.some((o) => o.type === t));
      setInspected(type ? { type } : undefined);
    }
  }, [objects, inspected]);

  const selectConfig = async (path: string) => {
    if (dirty && !window.confirm('Discard unsaved changes?')) return;
    setBusy(true);
    setError(undefined);
    try {
      await loadSession(await api.selectConfig(path));
      setPicking(false);
    } catch (e) {
      setError(describe(e));
    } finally {
      setBusy(false);
    }
  };

  const useUserSecret = async (key: string) => {
    setBusy(true);
    setError(undefined);
    try {
      await loadSession(await api.useUserSecret(key));
      setEditConnection(false);
    } catch (e) {
      setError(describe(e));
    } finally {
      setBusy(false);
    }
  };

  const connect = async (connection: string, provider: string) => {
    setBusy(true);
    setError(undefined);
    try {
      const result = await api.connect({ connection, provider: provider || undefined });
      setSession(result.session);
      setObjects(result.objects);
      setObjectsError(undefined);
      setEditConnection(false);
    } catch (e) {
      setError(describe(e));
    } finally {
      setBusy(false);
    }
  };

  const save = async (): Promise<boolean> => {
    setBusy(true);
    setError(undefined);
    try {
      const response = await api.saveConfig(config);
      setNotSaved(response.notSaved ?? []);
      setConfig(response.config);
      setSaved(JSON.stringify(response.config));
      const info = await api.session();
      setSession(info);
      toast.success('Config saved', { description: info.configPath ? fileName(info.configPath) : undefined });
      return true;
    } catch (e) {
      setError(describe(e));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const saveAndGenerate = async () => {
    if (dirty && !(await save())) return;
    setRun({ running: true, log: [] });
    try {
      await api.generate((event) => {
        if (event.type === 'log') setRun((r) => ({ ...r, log: [...r.log, event.line] }));
        if (event.type === 'result') {
          setRun((r) => ({ ...r, result: event.result }));
          // The engine may have updated the object lists in the config
          if (event.config) {
            setConfig(event.config);
            setSaved(JSON.stringify(event.config));
          }
          if (event.result.success) toast.success('Generation finished');
          else toast.error('Generation finished with errors');
        }
        if (event.type === 'error')
          setRun((r) => ({ ...r, error: { message: event.error, details: event.details } }));
      });
    } catch (e) {
      setRun((r) => ({ ...r, error: { message: describe(e) } }));
    } finally {
      setRun((r) => ({ ...r, running: false }));
      setSession(await api.session().catch(() => session));
    }
  };

  const canSave = dirty && !busy && !run.running;

  // Ctrl+S / Cmd+S saves
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 's' || !(event.ctrlKey || event.metaKey)) return;
      event.preventDefault();
      if (canSave) void save();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!session) {
    return (
      <main className="grid h-dvh place-items-center p-6">
        {error ? (
          <p role="alert" className="text-destructive font-mono text-sm whitespace-pre-wrap">
            {error}
          </p>
        ) : (
          <p className="text-muted-foreground flex items-center gap-2 text-sm">
            <Spinner className="size-4" />
            Loading…
          </p>
        )}
      </main>
    );
  }

  const project = session.project;
  const needsConfig = !session.configPath || picking;
  const needsConnection = !needsConfig && (!session.connection || editConnection);
  const warnings = [...session.warnings, ...notSaved, ...(objects?.warnings ?? [])];
  const currentConfig = session.configPath
    ? (session.configs.find((c) => session.configPath!.replace(/\\/g, '/').endsWith(c.replace(/\\/g, '/'))) ??
      '')
    : '';

  return (
    <div className="flex min-h-dvh flex-col md:h-dvh">
      <header className="bg-background/95 sticky top-0 z-10 flex min-h-12 flex-wrap items-center gap-x-3 gap-y-2 border-b px-3 py-2 backdrop-blur">
        <div className="flex items-baseline gap-2">
          <strong className="text-sm font-semibold tracking-tight">efcpt</strong>
          {project && (
            <span className="text-muted-foreground text-xs">
              {project.name} · EF Core {project.efVersion}
            </span>
          )}
        </div>
        {session.configPath && (
          <>
            <Separator orientation="vertical" className="hidden h-5 sm:block" />
            <NativeSelect
              size="sm"
              aria-label="Config file"
              className="max-w-64 font-mono text-xs"
              value={currentConfig}
              onChange={(e) =>
                e.target.value === '__new' ? setPicking(true) : void selectConfig(e.target.value)
              }
              disabled={busy || run.running}
            >
              {session.configs.map((c) => (
                <NativeSelectOption key={c} value={c}>
                  {c}
                </NativeSelectOption>
              ))}
              <NativeSelectOption value="__new">New config…</NativeSelectOption>
            </NativeSelect>
          </>
        )}
        {session.connection && (
          <Button
            variant="ghost"
            size="sm"
            className="text-muted-foreground max-w-80 min-w-0"
            onClick={() => setEditConnection(true)}
            title="Use a different connection"
          >
            <DatabaseIcon data-icon="inline-start" />
            <span className="truncate">
              {session.connection.source}
              {session.provider ? ` · ${session.provider}` : ''}
            </span>
          </Button>
        )}
        <div className="flex-1" />
        {!needsConfig && (
          <div className="flex items-center gap-2">
            {dirty && (
              <Badge variant="outline" className="text-warning-foreground border-warning-foreground/30">
                Unsaved changes
              </Badge>
            )}
            <Button variant="outline" size="sm" onClick={() => void save()} disabled={!canSave}>
              Save
            </Button>
            <Button
              size="sm"
              onClick={() => void saveAndGenerate()}
              disabled={busy || run.running || !session.connection}
            >
              {run.running && <Spinner data-icon="inline-start" />}
              {dirty ? 'Save & Generate' : 'Generate'}
            </Button>
          </div>
        )}
      </header>

      {needsConfig || needsConnection ? (
        <main className="flex min-h-0 flex-1 flex-col items-center gap-4 overflow-y-auto p-6 md:pt-16">
          {warnings.length > 0 && (
            <div className="w-full max-w-xl">
              <Warnings warnings={warnings} />
            </div>
          )}
          {needsConfig ? (
            <ConfigPicker
              session={session}
              busy={busy}
              error={error}
              onSelect={(p) => void selectConfig(p)}
              onCancel={picking ? () => setPicking(false) : undefined}
            />
          ) : (
            <ConnectionPanel
              session={session}
              busy={busy}
              error={error}
              onConnect={(c, p) => void connect(c, p)}
              onUseSecret={(key) => void useUserSecret(key)}
              onCancel={session.connection ? () => setEditConnection(false) : undefined}
            />
          )}
        </main>
      ) : (
        <main className="flex flex-1 flex-col md:grid md:min-h-0 md:grid-cols-[272px_minmax(0,1fr)] lg:grid-cols-[288px_minmax(0,1fr)_320px]">
          <aside className="flex max-h-[60dvh] min-h-0 flex-col border-b md:max-h-none md:border-r md:border-b-0">
            {objects ? (
              <>
                <ObjectNavigator
                  objects={objects.objects}
                  config={config}
                  inspected={inspected}
                  onInspect={(next) => {
                    setInspected(next);
                    setTab('objects');
                  }}
                  onChange={setConfig}
                />
                <div className="border-t p-2">
                  <Button
                    variant="ghost"
                    size="xs"
                    className="text-muted-foreground w-full"
                    onClick={() => void loadObjects(true)}
                  >
                    <RefreshCwIcon data-icon="inline-start" />
                    Reload from database
                  </Button>
                </div>
              </>
            ) : objectsError ? (
              <div className="flex flex-col gap-3 p-4">
                <p className="flex items-center gap-2 text-sm font-medium">
                  <CircleAlertIcon className="text-destructive size-4" aria-hidden />
                  Could not read the database objects.
                </p>
                <pre className="text-muted-foreground font-mono text-xs whitespace-pre-wrap">
                  {objectsError}
                </pre>
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" size="sm" onClick={() => void loadObjects(true)}>
                    Try again
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setEditConnection(true)}>
                    Change connection
                  </Button>
                </div>
              </div>
            ) : (
              <p className="text-muted-foreground flex items-center gap-2 p-4 text-sm" role="status">
                <Spinner className="size-3.5" />
                Reading database objects…
              </p>
            )}
          </aside>

          <div className="md:min-h-0 md:overflow-y-auto lg:contents">
            <section className="min-w-0 lg:min-h-0 lg:overflow-y-auto">
              <Tabs
                value={tab}
                onValueChange={(value) => setTab(value as 'objects' | 'settings')}
                className="gap-0"
              >
                <div className="bg-background/95 sticky top-0 z-[1] border-b px-6 pt-2 backdrop-blur">
                  <TabsList variant="line" aria-label="View">
                    <TabsTrigger value="objects">Objects</TabsTrigger>
                    <TabsTrigger value="settings">Settings</TabsTrigger>
                  </TabsList>
                </div>
                <div className="mx-auto flex w-full max-w-4xl flex-col gap-4 px-6 py-6">
                  {error && (
                    <Alert variant="destructive">
                      <CircleAlertIcon />
                      <AlertDescription className="font-mono text-xs whitespace-pre-wrap">
                        {error}
                      </AlertDescription>
                    </Alert>
                  )}
                  <TabsContent value="objects">
                    {objects && inspected ? (
                      <Inspector
                        inspected={inspected}
                        objects={objects.objects}
                        config={config}
                        wildcards={session.configKind !== 'vs'}
                        efVersion={project?.efVersion}
                        databaseType={objects.databaseType}
                        onChange={setConfig}
                      />
                    ) : objects ? (
                      <p className="text-muted-foreground text-sm">
                        The database has no tables, views or routines.
                      </p>
                    ) : null}
                  </TabsContent>
                  <TabsContent value="settings">
                    <SettingsForm
                      config={config}
                      isDacpac={session.connection?.isDacpac ?? false}
                      vs={session.configKind === 'vs'}
                      onChange={setConfig}
                    />
                  </TabsContent>
                </div>
              </Tabs>
            </section>

            <aside
              aria-label="Generation"
              className="bg-muted/30 flex flex-col gap-6 border-t p-4 lg:min-h-0 lg:overflow-y-auto lg:border-t-0 lg:border-l"
            >
              <Summary config={config} objects={objects?.objects} />
              <Warnings warnings={warnings} />
              <LastRun {...run} projectPath={project?.path} />
            </aside>
          </div>
        </main>
      )}
    </div>
  );
}

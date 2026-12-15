import { CheckCircle2Icon, ChevronRightIcon, CircleAlertIcon, TriangleAlertIcon } from 'lucide-react';
import { isGenerated, sectionForType } from '../../../src/config/selection';
import type { EfcptConfig, EngineObject, GenerateDocument } from '../../../src/server/api';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Spinner } from '@/components/ui/spinner';
import { cn } from '@/lib/utils';
import { effectiveValue, sections } from '../settings';
import { excludedColumns, objectTypes, typeTitles } from '../selection-edit';

export interface RunState {
  running: boolean;
  log: string[];
  result?: GenerateDocument;
  error?: { message: string; details?: string };
}

function relative(file: string, base?: string): string {
  if (!base) return file;
  const normalized = file.replace(/\\/g, '/');
  const root = base.replace(/\\/g, '/').replace(/\/[^/]*$/, '/');
  return normalized.startsWith(root) ? normalized.slice(root.length) : file;
}

function setting(config: EfcptConfig, section: 'names' | 'file-layout', key: string): string | undefined {
  const field = sections.find((s) => s.key === section)?.fields.find((f) => f.key === key);
  const value = field ? effectiveValue(config, section, field) : undefined;
  return typeof value === 'string' && value ? value : undefined;
}

function PanelSection(props: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn('flex flex-col gap-2', props.className)}>
      <h2 className="text-muted-foreground text-xs font-medium tracking-wide uppercase">{props.title}</h2>
      {props.children}
    </section>
  );
}

function Row(props: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-[13px]">
      <dt className="text-muted-foreground">{props.label}</dt>
      <dd className="min-w-0 truncate text-right tabular-nums">{props.value}</dd>
    </div>
  );
}

export function Summary(props: { config: EfcptConfig; objects?: EngineObject[] }) {
  const { config, objects } = props;
  let excluded = 0;
  const counts = objectTypes
    .map((type) => {
      const ofType = (objects ?? []).filter((o) => o.type === type);
      const section = sectionForType[type];
      const selected = ofType.filter((o) => isGenerated(config, section, o.displayName));
      for (const o of selected) excluded += excludedColumns(config, section, o.displayName).size;
      return { type, selected: selected.length, total: ofType.length };
    })
    .filter((c) => c.total > 0);
  const context = setting(config, 'names', 'dbcontext-name');
  const output = setting(config, 'file-layout', 'output-path');

  return (
    <PanelSection title="Ready to generate">
      <dl className="flex flex-col gap-1.5">
        {objects ? (
          counts.map((c) => (
            <Row key={c.type} label={typeTitles[c.type]} value={`${c.selected} of ${c.total}`} />
          ))
        ) : (
          <Row label="Objects" value="…" />
        )}
        {excluded > 0 && <Row label="Columns excluded" value={excluded} />}
        <Row
          label="DbContext"
          value={<span className="font-mono text-xs">{context ?? 'from the project'}</span>}
        />
        <Row label="Output" value={<span className="font-mono text-xs">{output ?? 'project folder'}</span>} />
      </dl>
    </PanelSection>
  );
}

export function Warnings(props: { warnings: string[] }) {
  if (props.warnings.length === 0) return null;
  return (
    <PanelSection title="Heads up">
      <ul className="flex flex-col gap-2">
        {props.warnings.map((w) => (
          <li
            key={w}
            className="bg-warning text-warning-foreground flex gap-2 rounded-md px-2.5 py-2 text-[13px] text-pretty"
          >
            <TriangleAlertIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            <span className="min-w-0 break-words">{w}</span>
          </li>
        ))}
      </ul>
    </PanelSection>
  );
}

export function LastRun(props: RunState & { projectPath?: string }) {
  const { result } = props;
  const files = result
    ? [
        result.contextFilePath,
        ...(result.contextConfigurationFilePaths ?? []),
        ...(result.entityTypeFilePaths ?? []),
      ].filter((f): f is string => Boolean(f))
    : [];
  const byFolder = new Map<string, string[]>();
  for (const file of files) {
    const rel = relative(file, props.projectPath);
    const folder = rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : '.';
    byFolder.set(folder, [...(byFolder.get(folder) ?? []), rel.slice(rel.lastIndexOf('/') + 1)]);
  }

  return (
    <PanelSection title="Last run">
      {props.running && (
        <p className="flex items-center gap-2 text-[13px]" role="status">
          <Spinner className="size-3.5" />
          Generating…
        </p>
      )}
      {props.error && (
        <div className="border-destructive/30 bg-destructive/5 text-destructive flex flex-col gap-1 rounded-md border px-2.5 py-2 text-[13px]">
          <p className="flex gap-2">
            <CircleAlertIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            {props.error.message}
          </p>
          {props.error.details && (
            <pre className="font-mono text-[11px] whitespace-pre-wrap">{props.error.details}</pre>
          )}
        </div>
      )}
      {result && (
        <div className="flex flex-col gap-2">
          <h3 className="flex items-center gap-2 text-sm font-medium">
            {result.success ? (
              <CheckCircle2Icon className="text-success size-4" aria-hidden />
            ) : (
              <CircleAlertIcon className="text-destructive size-4" aria-hidden />
            )}
            {result.success
              ? `Generated ${files.length} ${files.length === 1 ? 'file' : 'files'}`
              : 'Generation finished with errors'}
          </h3>
          {result.errors.map((e) => (
            <p key={e} className="text-destructive text-[13px]">
              {e}
            </p>
          ))}
          {result.warnings.map((w) => (
            <p key={w} className="text-warning-foreground text-[13px]">
              {w}
            </p>
          ))}
          <ul className="flex flex-col gap-1">
            {[...byFolder].map(([folder, names]) => (
              <li key={folder}>
                <Collapsible defaultOpen={byFolder.size < 4}>
                  <CollapsibleTrigger className="group/folder hover:text-foreground text-muted-foreground flex w-full items-center gap-1 font-mono text-xs">
                    <ChevronRightIcon className="size-3 transition-transform duration-150 group-data-open/folder:rotate-90" />
                    <span className="truncate">{folder}</span>
                    <span className="ml-auto tabular-nums">{names.length}</span>
                  </CollapsibleTrigger>
                  <CollapsibleContent>
                    <ul className="mt-1 ml-4 flex flex-col gap-0.5 border-l pl-2">
                      {names.map((n) => (
                        <li key={n} className="truncate font-mono text-xs">
                          {n}
                        </li>
                      ))}
                    </ul>
                  </CollapsibleContent>
                </Collapsible>
              </li>
            ))}
          </ul>
          {result.readmePath && (
            <p className="text-muted-foreground text-xs">
              Next steps are in{' '}
              <code className="font-mono">{relative(result.readmePath, props.projectPath)}</code>
            </p>
          )}
        </div>
      )}
      {props.log.length > 0 && (
        <Collapsible defaultOpen={props.running || !result?.success}>
          <CollapsibleTrigger className="group/log text-muted-foreground hover:text-foreground flex items-center gap-1 text-xs">
            <ChevronRightIcon className="size-3 transition-transform duration-150 group-data-open/log:rotate-90" />
            Engine output
          </CollapsibleTrigger>
          <CollapsibleContent>
            <pre className="mt-1.5 max-h-72 overflow-auto rounded-md bg-zinc-950 p-2.5 font-mono text-[11px] leading-relaxed text-zinc-200">
              {props.log.join('\n')}
            </pre>
          </CollapsibleContent>
        </Collapsible>
      )}
      {!props.running && !result && !props.error && (
        <p className="text-muted-foreground text-[13px]">Nothing generated yet in this session.</p>
      )}
    </PanelSection>
  );
}

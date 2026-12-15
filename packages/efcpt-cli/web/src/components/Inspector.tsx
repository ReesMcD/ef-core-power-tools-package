import { useState } from 'react';
import { KeyRoundIcon, LinkIcon, PlusIcon, XIcon } from 'lucide-react';
import { getEntries, isGenerated, sectionForType, type ConfigEntry } from '../../../src/config/selection';
import type { EfcptConfig, EngineObject } from '../../../src/server/api';
import type { ObjectType } from '../../../src/engine/contract';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import {
  excludedColumns,
  mapsJsonToString,
  qualifiedName,
  setEntries,
  setMany,
  toggleColumn,
  typeSingular,
  typeTitles,
} from '../selection-edit';
import type { Inspected } from './ObjectNavigator';

interface Props {
  inspected: Inspected;
  objects: EngineObject[];
  config: EfcptConfig;
  /** False for a Visual Studio extension config, which has no exclusion rules. */
  wildcards: boolean;
  efVersion?: number;
  databaseType?: string;
  onChange(config: EfcptConfig): void;
}

export function Inspector(props: Props) {
  const object = props.inspected.displayName
    ? props.objects.find(
        (o) => o.type === props.inspected.type && o.displayName === props.inspected.displayName,
      )
    : undefined;
  return object ? (
    <ObjectDetail {...props} object={object} />
  ) : (
    <TypeOverview {...props} type={props.inspected.type} />
  );
}

function ExclusionRules(props: { config: EfcptConfig; type: ObjectType; onChange(c: EfcptConfig): void }) {
  const section = sectionForType[props.type];
  const [draft, setDraft] = useState('');
  const entries = getEntries(props.config, section);
  const rules = entries.filter((e) => e.exclusionWildcard);
  const update = (next: ConfigEntry[]) => props.onChange(setEntries(props.config, section, next));
  const add = () => {
    const pattern = draft.trim();
    if (!pattern.includes('*')) return;
    update([{ exclusionWildcard: pattern }, ...entries]);
    setDraft('');
  };

  return (
    <section className="flex flex-col gap-3">
      <div>
        <h3 className="text-sm font-medium">Exclusion rules</h3>
        <p className="text-muted-foreground text-[13px] text-pretty">
          Leave out every {typeSingular[props.type]} whose name matches, now and when new ones appear.{' '}
          <code className="font-mono text-xs">*Log</code>, <code className="font-mono text-xs">Temp*</code>{' '}
          and <code className="font-mono text-xs">[audit].*</code> all work.
        </p>
      </div>
      {rules.length > 0 ? (
        <ul className="flex flex-wrap gap-1.5">
          {rules.map((rule) => (
            <li key={rule.exclusionWildcard}>
              <Badge variant="secondary" className="gap-1 pr-0.5 font-mono">
                {rule.exclusionWildcard}
                <button
                  type="button"
                  className="hover:bg-foreground/10 grid size-4 place-items-center rounded-sm"
                  aria-label={`Remove rule ${rule.exclusionWildcard}`}
                  onClick={() => update(entries.filter((e) => e !== rule))}
                >
                  <XIcon className="size-3" />
                </button>
              </Badge>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground text-[13px]">No rules yet.</p>
      )}
      <form
        className="flex max-w-md gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <Input
          className="h-8 font-mono text-[13px]"
          placeholder="e.g. *Log or [audit].*"
          aria-label="New exclusion rule"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
        />
        <Button type="submit" variant="outline" disabled={!draft.includes('*')}>
          <PlusIcon data-icon="inline-start" />
          Add rule
        </Button>
      </form>
    </section>
  );
}

function TypeOverview(props: Props & { type: ObjectType }) {
  const { type, config } = props;
  const section = sectionForType[type];
  const ofType = props.objects.filter((o) => o.type === type);
  const selected = ofType.filter((o) => isGenerated(config, section, o.displayName)).length;
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h2 className="text-lg font-semibold tracking-tight">{typeTitles[type]}</h2>
        <p className="text-muted-foreground text-[13px] tabular-nums">
          {selected} of {ofType.length} generated. Pick one on the left to see its columns.
        </p>
      </header>
      {props.wildcards ? (
        <ExclusionRules config={config} type={type} onChange={props.onChange} />
      ) : (
        <p className="text-muted-foreground text-[13px] text-pretty">
          This Visual Studio extension config has no exclusion rules: tick or untick objects on the left.
        </p>
      )}
    </div>
  );
}

function ObjectDetail(props: Props & { object: EngineObject }) {
  const { object, config } = props;
  const section = sectionForType[object.type];
  const selected = isGenerated(config, section, object.displayName);
  const excluded = excludedColumns(config, section, object.displayName);
  const columns = object.type === 'table' || object.type === 'view' ? (object.columns ?? []) : [];

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-start gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="capitalize">
              {typeSingular[object.type]}
            </Badge>
          </div>
          <h2 className="truncate font-mono text-lg font-semibold tracking-tight" title={object.displayName}>
            {qualifiedName(object)}
          </h2>
          {columns.length > 0 && (
            <p className="text-muted-foreground text-[13px] tabular-nums">
              {columns.length} {columns.length === 1 ? 'column' : 'columns'}
              {excluded.size > 0 && ` · ${excluded.size} excluded`}
            </p>
          )}
        </div>
        <label className="bg-muted/50 flex h-8 items-center gap-2 rounded-md border px-3 text-[13px]">
          <Checkbox
            checked={selected}
            onCheckedChange={(checked) =>
              props.onChange(setMany(config, section, [object.displayName], checked === true))
            }
          />
          Generate this {typeSingular[object.type]}
        </label>
      </header>

      {columns.length > 0 ? (
        <div className="flex flex-col gap-2">
          <div className="overflow-hidden rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/40 hover:bg-muted/40">
                  <TableHead className="w-10" />
                  <TableHead>Column</TableHead>
                  <TableHead>Store type</TableHead>
                  <TableHead className="text-right">Notes</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {columns.map((column) => {
                  const isExcluded = excluded.has(column.name);
                  const jsonString = mapsJsonToString(column.storeType, props.efVersion, props.databaseType);
                  return (
                    <TableRow
                      key={column.name}
                      className={cn((!selected || isExcluded) && 'text-muted-foreground')}
                    >
                      <TableCell>
                        <Checkbox
                          aria-label={`${column.name} ${column.storeType ?? ''}`.trim()}
                          disabled={!selected || column.isPrimaryKey}
                          checked={selected && !isExcluded}
                          onCheckedChange={(checked) =>
                            props.onChange(
                              toggleColumn(
                                config,
                                section,
                                object.displayName,
                                column.name,
                                checked !== true,
                              ),
                            )
                          }
                        />
                      </TableCell>
                      <TableCell className={cn('font-mono text-[13px]', isExcluded && 'line-through')}>
                        {column.name}
                      </TableCell>
                      <TableCell className="text-muted-foreground font-mono text-xs">
                        {column.storeType}
                      </TableCell>
                      <TableCell>
                        <div className="flex justify-end gap-1">
                          {column.isPrimaryKey && (
                            <Badge variant="secondary" className="gap-1">
                              <KeyRoundIcon data-icon="inline-start" />
                              key
                            </Badge>
                          )}
                          {column.isForeignKey && (
                            <Badge variant="secondary" className="gap-1">
                              <LinkIcon data-icon="inline-start" />
                              FK
                            </Badge>
                          )}
                          {jsonString && (
                            <Tooltip>
                              <TooltipTrigger
                                render={
                                  <Badge className="bg-warning text-warning-foreground cursor-default font-mono" />
                                }
                              >
                                json → string
                              </TooltipTrigger>
                              <TooltipContent className="max-w-64">
                                EF Core {props.efVersion} can&apos;t map SQL Server&apos;s json type, so this
                                column becomes a string property with a comment saying it holds JSON.
                              </TooltipContent>
                            </Tooltip>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
          <p className="text-muted-foreground text-xs">
            {selected
              ? 'Untick a column to leave it out of the entity. Key columns always stay.'
              : `This ${typeSingular[object.type]} isn't generated, so none of its columns are.`}
          </p>
        </div>
      ) : (
        <p className="text-muted-foreground max-w-prose text-[13px] text-pretty">
          {object.type === 'table' || object.type === 'view'
            ? 'The database reported no columns for this object.'
            : `A ${typeSingular[object.type]} has no column options: its parameters and result types come from the database.`}
        </p>
      )}
    </div>
  );
}

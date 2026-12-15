import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ChevronRightIcon, SearchIcon } from 'lucide-react';
import {
  isGenerated,
  refreshesObjectLists,
  sectionForType,
  type ConfigSection,
} from '../../../src/config/selection';
import type { EfcptConfig, EngineObject } from '../../../src/server/api';
import type { ObjectType } from '../../../src/engine/contract';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Kbd } from '@/components/ui/kbd';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { cn } from '@/lib/utils';
import { excludedColumns, objectTypes, setMany, typeTitles } from '../selection-edit';

/** Groups with more objects than this start collapsed, to keep large databases responsive. */
const autoExpandLimit = 150;

export interface Inspected {
  type: ObjectType;
  /** The object shown in the inspector; the type's overview when undefined. */
  displayName?: string;
}

interface Props {
  objects: EngineObject[];
  config: EfcptConfig;
  inspected?: Inspected;
  onInspect(inspected: Inspected): void;
  onChange(config: EfcptConfig): void;
}

function Twisty(props: { open: boolean; label: string; onToggle(): void }) {
  return (
    <button
      type="button"
      className="text-muted-foreground hover:text-foreground grid size-5 shrink-0 place-items-center rounded-sm"
      aria-label={`${props.open ? 'Collapse' : 'Expand'} ${props.label}`}
      aria-expanded={props.open}
      onClick={props.onToggle}
    >
      <ChevronRightIcon
        className={cn(
          'size-3.5 transition-transform duration-150 ease-(--ease-out-strong)',
          props.open && 'rotate-90',
        )}
      />
    </button>
  );
}

function GroupCheckbox(props: {
  label: string;
  selected: number;
  total: number;
  onChange(checked: boolean): void;
}) {
  const { selected, total } = props;
  return (
    <Checkbox
      aria-label={`Select all in ${props.label}`}
      checked={selected > 0 && selected < total ? 'indeterminate' : selected > 0 && selected === total}
      onCheckedChange={(checked) => props.onChange(checked === true)}
    />
  );
}

function Group(props: {
  title: string;
  names: string[];
  config: EfcptConfig;
  section: ConfigSection;
  depth: number;
  defaultOpen: boolean;
  active?: boolean;
  onTitleClick?: () => void;
  onChange(c: EfcptConfig): void;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(props.defaultOpen);
  useEffect(() => setOpen(props.defaultOpen), [props.defaultOpen]);
  const selected = props.names.filter((n) => isGenerated(props.config, props.section, n)).length;
  return (
    <li>
      <div
        className={cn(
          'hover:bg-muted/60 flex h-7 items-center gap-1.5 rounded-md pr-2',
          props.active && 'bg-accent',
        )}
        style={{ paddingLeft: props.depth * 14 + 2 }}
      >
        <Twisty open={open} label={props.title} onToggle={() => setOpen(!open)} />
        <GroupCheckbox
          label={props.title}
          selected={selected}
          total={props.names.length}
          onChange={(checked) => props.onChange(setMany(props.config, props.section, props.names, checked))}
        />
        <button
          type="button"
          className={cn(
            'min-w-0 flex-1 truncate text-left',
            props.depth === 0 ? 'text-[13px] font-medium' : 'text-muted-foreground font-mono text-xs',
          )}
          onClick={props.onTitleClick ?? (() => setOpen(!open))}
        >
          {props.title}
        </button>
        <span className="text-muted-foreground font-mono text-[11px] tabular-nums">
          {selected}/{props.names.length}
        </span>
      </div>
      {open && <ul>{props.children}</ul>}
    </li>
  );
}

function ObjectRow(props: {
  object: EngineObject;
  config: EfcptConfig;
  section: ConfigSection;
  depth: number;
  active: boolean;
  onInspect(): void;
  onChange(c: EfcptConfig): void;
}) {
  const { object, config, section } = props;
  const selected = isGenerated(config, section, object.displayName);
  const excluded = excludedColumns(config, section, object.displayName).size;
  return (
    <li>
      <div
        className={cn(
          'hover:bg-muted/60 flex h-7 items-center gap-1.5 rounded-md pr-2',
          props.active && 'bg-accent hover:bg-accent',
        )}
        style={{ paddingLeft: props.depth * 14 + 2 + 20 }}
      >
        <Checkbox
          aria-label={object.name}
          checked={selected}
          onCheckedChange={(checked) =>
            props.onChange(setMany(config, section, [object.displayName], checked === true))
          }
        />
        <button
          type="button"
          aria-current={props.active ? 'true' : undefined}
          className={cn(
            'min-w-0 flex-1 truncate text-left text-[13px]',
            !selected && 'text-muted-foreground',
          )}
          onClick={props.onInspect}
          title={object.displayName}
        >
          {object.name}
        </button>
        {excluded > 0 && (
          <span
            className="text-muted-foreground font-mono text-[11px] tabular-nums"
            title={`${excluded} ${excluded === 1 ? 'column' : 'columns'} excluded`}
          >
            −{excluded}
          </span>
        )}
      </div>
    </li>
  );
}

export function ObjectNavigator({ objects, config, inspected, onInspect, onChange }: Props) {
  const [search, setSearch] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  const query = search.trim().toLowerCase();
  const visible = useMemo(
    () => (query ? objects.filter((o) => o.displayName.toLowerCase().includes(query)) : objects),
    [objects, query],
  );

  // "/" jumps to the filter, as in most code tools
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (event.key !== '/' || target?.closest('input, textarea, select, [contenteditable]')) return;
      event.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const total = objects.length;
  const selectedTotal = objects.filter((o) =>
    isGenerated(config, sectionForType[o.type], o.displayName),
  ).length;
  const allVisible = (selected: boolean) => {
    let next = config;
    for (const type of objectTypes) {
      const names = visible.filter((o) => o.type === type).map((o) => o.displayName);
      if (names.length) next = setMany(next, sectionForType[type], names, selected);
    }
    onChange(next);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-col gap-2 p-3 pb-2">
        <InputGroup className="h-8">
          <InputGroupAddon>
            <SearchIcon />
          </InputGroupAddon>
          <InputGroupInput
            ref={searchRef}
            type="search"
            placeholder="Filter objects"
            aria-label="Filter objects"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setSearch('');
            }}
          />
          <InputGroupAddon align="inline-end">
            <Kbd>/</Kbd>
          </InputGroupAddon>
        </InputGroup>
        <div className="flex items-center gap-1">
          <span className="text-muted-foreground flex-1 text-xs tabular-nums">
            {selectedTotal} of {total} selected
          </span>
          <Button variant="ghost" size="xs" onClick={() => allVisible(true)}>
            Select {query ? 'shown' : 'all'}
          </Button>
          <Button variant="ghost" size="xs" onClick={() => allVisible(false)}>
            Select none{query ? ' shown' : ''}
          </Button>
        </div>
      </div>
      <nav aria-label="Database objects" className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        <ul className="flex flex-col gap-px">
          {objectTypes.map((type) => {
            const section = sectionForType[type];
            const ofType = visible.filter((o) => o.type === type);
            if (ofType.length === 0 && !objects.some((o) => o.type === type)) return null;
            const schemas = [...new Set(ofType.map((o) => o.schema ?? ''))].sort();
            const row = (o: EngineObject, depth: number) => (
              <ObjectRow
                key={o.displayName}
                object={o}
                config={config}
                section={section}
                depth={depth}
                active={inspected?.type === type && inspected.displayName === o.displayName}
                onInspect={() => onInspect({ type, displayName: o.displayName })}
                onChange={onChange}
              />
            );
            return (
              <Group
                key={type}
                title={typeTitles[type]}
                names={ofType.map((o) => o.displayName)}
                config={config}
                section={section}
                depth={0}
                defaultOpen
                active={inspected?.type === type && !inspected.displayName}
                onTitleClick={() => onInspect({ type })}
                onChange={onChange}
              >
                {schemas.length === 1
                  ? ofType.map((o) => row(o, 1))
                  : schemas.map((schema) => {
                      const inSchema = ofType.filter((o) => (o.schema ?? '') === schema);
                      return schema ? (
                        <Group
                          key={schema}
                          title={schema}
                          names={inSchema.map((o) => o.displayName)}
                          config={config}
                          section={section}
                          depth={1}
                          defaultOpen={Boolean(query) || inSchema.length <= autoExpandLimit}
                          onChange={onChange}
                        >
                          {inSchema.map((o) => row(o, 2))}
                        </Group>
                      ) : (
                        inSchema.map((o) => row(o, 1))
                      );
                    })}
              </Group>
            );
          })}
        </ul>
        {refreshesObjectLists(config) && (
          <p className="text-muted-foreground mt-3 px-2 text-xs leading-relaxed text-pretty">
            New database objects are added and generated automatically (
            <code className="font-mono">refresh-object-lists</code> is on). Untick them to leave them out.
          </p>
        )}
      </nav>
    </div>
  );
}

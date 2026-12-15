import { RotateCcwIcon } from 'lucide-react';
import type { EfcptConfig } from '../../../src/server/api';
import { vsSettingKeys } from '../../../src/config/vs-options';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Textarea } from '@/components/ui/textarea';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import {
  disabledReason,
  effectiveValue,
  getValue,
  sections,
  setValue,
  type Field,
  type SectionKey,
} from '../settings';

interface Props {
  config: EfcptConfig;
  isDacpac: boolean;
  /** Editing a Visual Studio extension efpt.*.config.json: only the options it can hold are shown. */
  vs?: boolean;
  onChange(config: EfcptConfig): void;
}

function ResetButton(props: { title: string; onReset(): void }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            className="text-muted-foreground hover:text-foreground hover:bg-muted grid size-6 shrink-0 place-items-center rounded-md"
            aria-label={`Use the default for ${props.title}`}
            onClick={props.onReset}
          />
        }
      >
        <RotateCcwIcon className="size-3.5" />
      </TooltipTrigger>
      <TooltipContent>Remove from the config and use the engine default</TooltipContent>
    </Tooltip>
  );
}

function FieldInput(props: {
  field: Field;
  section: SectionKey;
  config: EfcptConfig;
  disabled?: string;
  onChange(c: EfcptConfig): void;
}) {
  const { field, section, config } = props;
  const id = `${section}.${field.key}`;
  const value = effectiveValue(config, section, field);
  const explicit = getValue(config, section, field.key) !== undefined;
  const set = (v: unknown) => props.onChange(setValue(config, section, field.key, v));
  const reset = explicit ? <ResetButton title={field.title} onReset={() => set(undefined)} /> : null;
  const note = props.disabled ? <p className="text-muted-foreground text-xs">{props.disabled}</p> : null;

  switch (field.kind) {
    case 'boolean':
      return (
        <div className="flex items-start gap-2 py-1.5 sm:col-span-2" title={props.disabled}>
          <label
            className={cn('flex flex-1 items-start gap-2.5 text-[13px]', props.disabled && 'opacity-60')}
          >
            <Checkbox
              className="mt-px"
              checked={value === true}
              disabled={Boolean(props.disabled) && value !== true}
              onCheckedChange={(checked) => set(checked === true)}
            />
            <span className="flex flex-col gap-0.5">
              <span>{field.title}</span>
              {note}
            </span>
          </label>
          {reset}
        </div>
      );
    case 'enum':
      return (
        <div className="flex flex-col gap-1.5">
          <div className="flex h-6 items-center justify-between gap-2">
            <label htmlFor={id} className="text-[13px] font-medium">
              {field.title}
            </label>
            {reset}
          </div>
          <NativeSelect
            id={id}
            className="w-full"
            value={String(value ?? '')}
            onChange={(e) => set(e.target.value)}
          >
            {field.options!.map((o) => (
              <NativeSelectOption key={o}>{o}</NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
      );
    case 'text':
    case 'nullable-text':
      return (
        <div className="flex flex-col gap-1.5">
          <div className="flex h-6 items-center justify-between gap-2">
            <label htmlFor={id} className="text-[13px] font-medium">
              {field.title}
            </label>
            {reset}
          </div>
          <Input
            id={id}
            type="text"
            className="font-mono text-[13px]"
            value={typeof value === 'string' ? value : ''}
            placeholder={field.kind === 'nullable-text' ? '(default)' : ''}
            disabled={Boolean(props.disabled)}
            onChange={(e) => set(e.target.value === '' ? undefined : e.target.value)}
          />
          {note}
        </div>
      );
    case 'string-list': {
      const list = Array.isArray(value) ? (value as string[]) : [];
      return (
        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <div className="flex h-6 items-center justify-between gap-2">
            <label htmlFor={id} className="text-[13px] font-medium">
              {field.title}
            </label>
            {reset}
          </div>
          <Textarea
            id={id}
            rows={3}
            className="font-mono text-[13px]"
            placeholder="One word per line"
            value={list.join('\n')}
            onChange={(e) => {
              const words = e.target.value.split('\n').map((w) => w.trim());
              set(words.some(Boolean) ? words : undefined);
            }}
            onBlur={(e) => {
              const words = e.target.value
                .split('\n')
                .map((w) => w.trim())
                .filter(Boolean);
              set(words.length ? words : undefined);
            }}
          />
        </div>
      );
    }
    default: {
      const current = getValue(config, section, field.key);
      const count = Array.isArray(current) ? current.length : 0;
      return (
        <div className="flex flex-col gap-1 sm:col-span-2">
          <span className="text-[13px] font-medium">{field.title}</span>
          <span className="text-muted-foreground text-xs">
            {count ? `${count} entries. ` : ''}Edit this one in the config file.
          </span>
        </div>
      );
    }
  }
}

export function SettingsForm({ config, isDacpac, vs, onChange }: Props) {
  const shown = sections
    .map((section) => ({
      ...section,
      fields: vs
        ? section.fields.filter((f) => vsSettingKeys.includes(`${section.key}.${f.key}`))
        : section.fields,
    }))
    .filter((section) => section.fields.length > 0);
  return (
    <div className="flex flex-col gap-6">
      <p className="text-muted-foreground max-w-prose text-[13px] text-pretty">
        {vs
          ? "This is the Visual Studio extension's config, so it stays in the extension's format and both tools can use it. Only the options the extension has are shown; the reset button sets an option back to the engine's default."
          : "Options you don't change stay out of the config file and use the engine's defaults. The reset button next to a changed option removes it again."}
      </p>
      {shown.map((section) => (
        <fieldset key={section.key} className="flex flex-col gap-3">
          <legend className="mb-3 text-sm font-semibold">{section.title}</legend>
          <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
            {section.fields.map((field) => (
              <FieldInput
                key={field.key}
                field={field}
                section={section.key}
                config={config}
                disabled={disabledReason(config, section.key, field.key, isDacpac)}
                onChange={onChange}
              />
            ))}
          </div>
        </fieldset>
      ))}
    </div>
  );
}

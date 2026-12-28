import type { ReactNode } from 'react';
import { Check, ChevronDown, X } from 'lucide-react';

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (value: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} className={`toggle ${checked ? 'on' : ''}`} onClick={() => onChange(!checked)}>
      <span />
    </button>
  );
}

export function SettingRow({ title, description, children, stacked = false }: {
  title: string; description?: string; children: ReactNode; stacked?: boolean;
}) {
  return (
    <div className={`setting-row ${stacked ? 'stacked' : ''}`}>
      <div className="setting-copy"><strong>{title}</strong>{description && <p>{description}</p>}</div>
      <div className="setting-control">{children}</div>
    </div>
  );
}

export function Segmented<T extends string>({ value, options, onChange, label }: {
  value: T; options: Array<{ value: T; label: string }>; onChange: (value: T) => void; label: string;
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((option) => (
        <button type="button" key={option.value} className={value === option.value ? 'active' : ''} onClick={() => onChange(option.value)}>
          {option.value === value && <Check />}{option.label}
        </button>
      ))}
    </div>
  );
}

export function SelectField<T extends string | number>({ value, options, onChange, label }: {
  value: T; options: Array<{ value: T; label: string }>; onChange: (value: T) => void; label: string;
}) {
  return (
    <label className="select-wrap">
      <span className="sr-only">{label}</span>
      <select value={value} onChange={(event) => onChange((typeof value === 'number' ? Number(event.target.value) : event.target.value) as T)}>
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
      <ChevronDown />
    </label>
  );
}

export function RangeField({ value, min, max, step = 1, unit, onChange, label }: {
  value: number; min: number; max: number; step?: number; unit: string; onChange: (value: number) => void; label: string;
}) {
  return (
    <div className="range-field">
      <div className="range-control">
        <input aria-label={label} type="range" min={min} max={max} step={step} value={value} onChange={(event) => onChange(Number(event.target.value))} />
        <output>{value}{unit}</output>
      </div>
      <div className="range-limits"><span>{min}{unit}</span><span>{max}{unit}</span></div>
    </div>
  );
}

export function Toast({ message, tone = 'success', onClose }: { message: string; tone?: 'success' | 'error'; onClose: () => void }) {
  return (
    <div className={`toast toast-${tone}`} role="status">
      <span className="toast-dot" />{message}
      <button type="button" aria-label="关闭提示" onClick={onClose}><X /></button>
    </div>
  );
}

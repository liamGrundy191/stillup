import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Button } from './Button';
import styles from './Controls.module.css';

/** A row of figures, e.g. uptime, avg, p95. `null` values render as "—". */
export function StatRow({ children }: { children: ReactNode }) {
  return <dl className={styles.stats}>{children}</dl>;
}

export function Stat({
  label,
  value,
  unit,
  tone,
}: {
  label: string;
  value: number | string | null;
  unit?: string;
  tone?: 'UP' | 'DOWN';
}) {
  return (
    <div className={`${styles.stat} ${tone ? styles[`tone${tone}`] : ''}`}>
      <dt>{label}</dt>
      <dd className="figure">
        {value ?? '—'}
        {value != null && unit && <span className={styles.unit}>{unit}</span>}
      </dd>
    </div>
  );
}

/** Pick one of a few options, e.g. the 24 h / 7 d window. Built on radio buttons, so arrow keys work. */
export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  /** Read by screen readers only. */
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const name = useId();
  return (
    <fieldset className={styles.segmented}>
      <legend className="visually-hidden">{label}</legend>
      {options.map((o) => (
        <label key={o.value} className={styles.segment}>
          <input
            type="radio"
            name={name}
            value={o.value}
            checked={o.value === value}
            onChange={() => onChange(o.value)}
          />
          <span>{o.label}</span>
        </label>
      ))}
    </fieldset>
  );
}

/** Asks before a destructive action. Controlled: you own `open`. */
export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  pending = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  children?: ReactNode;
  confirmLabel: string;
  pending?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className={styles.dialog}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        if (!pending) onCancel();
      }}
    >
      <div className={styles.dialogBody}>
        <h2 id={titleId}>{title}</h2>
        {children && <p>{children}</p>}
      </div>
      <div className={styles.dialogActions}>
        <Button onClick={onCancel} disabled={pending} autoFocus>
          Cancel
        </Button>
        <Button variant="dangerSolid" onClick={onConfirm} loading={pending}>
          {confirmLabel}
        </Button>
      </div>
    </dialog>
  );
}

export type IncidentRow = {
  id: string;
  /** Pre-formatted, e.g. "28 Nov, 14:02". */
  started: string;
  /** e.g. "12 min"; `null` while ongoing. */
  duration: string | null;
  cause: string | null;
};

/** The incident record. Resolved incidents stay listed; an ongoing one sits in the down band. */
export function IncidentTable({ incidents }: { incidents: IncidentRow[] }) {
  return (
    <table className={styles.incidents}>
      <thead>
        <tr>
          <th scope="col">Started</th>
          <th scope="col">Duration</th>
          <th scope="col">Cause</th>
        </tr>
      </thead>
      <tbody>
        {incidents.map((i) => (
          <tr key={i.id} className={i.duration == null ? styles.ongoing : undefined}>
            <td>{i.started}</td>
            <td>
              {i.duration == null ? (
                <span className={styles.ongoingLabel}>Ongoing</span>
              ) : (
                <span className={styles.resolvedLabel}>Resolved after {i.duration}</span>
              )}
            </td>
            <td>{i.cause ?? '—'}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

import styles from './Status.module.css';

export type MonitorState = 'UP' | 'DOWN' | 'PENDING' | 'PAUSED';

const LABELS: Record<MonitorState, string> = {
  UP: 'Up',
  DOWN: 'Down',
  PENDING: 'Pending',
  PAUSED: 'Paused',
};

/** A monitor's state as a chart cell plus its word. `hideLabel` keeps the word for screen readers only. */
export function StatusDot({
  status,
  hideLabel = false,
}: {
  status: MonitorState;
  hideLabel?: boolean;
}) {
  return (
    <span className={`${styles.status} ${styles[status]}`}>
      <span className={styles.mark} aria-hidden />
      <span className={hideLabel ? 'visually-hidden' : undefined}>{LABELS[status]}</span>
    </span>
  );
}

export type Reading = {
  /** ISO time of the check; also the React key, so a new reading animates in. */
  at: string;
  success: boolean;
  responseTimeMs?: number | null;
};

/**
 * The last N checks as a row of cells. Pass readings oldest first.
 * Missing slots (a new monitor) show as empty cells so every strip is the same width.
 * The third failure in a row is outlined: that's where an incident opens.
 */
export function ReadingsStrip({ readings, slots = 20 }: { readings: Reading[]; slots?: number }) {
  const shown = readings.slice(-slots);
  const failed = shown.filter((r) => !r.success).length;
  // Consecutive failures up to and including each reading.
  const streaks = shown.reduce<number[]>(
    (acc, r) => [...acc, r.success ? 0 : (acc.at(-1) ?? 0) + 1],
    [],
  );

  const cells = shown.map((r, i) => {
    const title = `${new Date(r.at).toLocaleString()}: ${
      r.success ? `${r.responseTimeMs ?? '?'} ms` : 'failed'
    }`;
    const cls = [
      styles.cell,
      r.success ? styles.ok : styles.fail,
      streaks[i] === 3 && styles.escalation,
      i === shown.length - 1 && styles.new,
    ]
      .filter(Boolean)
      .join(' ');
    return <span key={r.at} className={cls} title={title} />;
  });

  return (
    <span
      className={styles.strip}
      role="img"
      aria-label={
        shown.length
          ? `Last ${shown.length} checks: ${shown.length - failed} up, ${failed} failed`
          : 'No checks yet'
      }
    >
      {Array.from({ length: slots - shown.length }, (_, i) => (
        <span key={`empty-${i}`} className={`${styles.cell} ${styles.empty}`} />
      ))}
      {cells}
    </span>
  );
}

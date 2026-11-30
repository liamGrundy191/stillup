import type { ReactNode } from 'react';
import styles from './MonitorList.module.css';
import { ReadingsStrip, StatusDot, type MonitorState, type Reading } from './Status';

/** The dashboard's monitor table. Put `<MonitorRow>`s inside; sort them yourself (down first). */
export function MonitorList({ children }: { children: ReactNode }) {
  return (
    <table className={styles.table}>
      <thead>
        <tr>
          <th scope="col">
            <span className="visually-hidden">Status</span>
          </th>
          <th scope="col">Monitor</th>
          <th scope="col">Last checks</th>
          <th scope="col" className={styles.num}>
            Response
          </th>
          <th scope="col" className={styles.num}>
            Uptime 24 h
          </th>
          <th scope="col" className={styles.num}>
            Checked
          </th>
        </tr>
      </thead>
      <tbody>{children}</tbody>
    </table>
  );
}

export function MonitorRow({
  status,
  title,
  url,
  readings,
  lastResponseMs,
  uptimePct,
  checkedLabel,
}: {
  status: MonitorState;
  /** The monitor's name, usually wrapped in a router `<Link>`; the whole row becomes clickable. */
  title: ReactNode;
  url: string;
  readings: Reading[];
  lastResponseMs: number | null;
  uptimePct: number | null;
  /** e.g. "20 s ago"; `null` before the first check. */
  checkedLabel: string | null;
}) {
  return (
    <tr className={`${styles.row} ${styles[`row${status}`] ?? ''}`}>
      <td className={styles.cStatus}>
        <StatusDot status={status} hideLabel />
      </td>
      <td className={styles.cName}>
        <div className={styles.name}>
          {title}
          <span className={styles.url}>{url}</span>
        </div>
      </td>
      <td className={styles.cStrip}>
        <ReadingsStrip readings={readings} />
      </td>
      <td className={`${styles.num} ${styles.cLast}`} data-label="Response">
        {lastResponseMs == null ? (
          <span className={styles.muted}>—</span>
        ) : (
          <>
            <span className="figure">{lastResponseMs}</span> ms
          </>
        )}
      </td>
      <td
        className={`${styles.num} ${styles.cUptime} ${uptimePct != null && uptimePct < 99 ? styles.low : ''}`}
        data-label="Uptime"
      >
        {uptimePct == null ? (
          <span className={styles.muted}>—</span>
        ) : (
          <>
            <span className="figure">{uptimePct.toFixed(2)}</span> %
          </>
        )}
      </td>
      <td className={`${styles.num} ${styles.cChecked}`}>
        {checkedLabel ?? <span className={styles.muted}>Not yet</span>}
      </td>
    </tr>
  );
}

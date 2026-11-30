import { RotateCw } from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';
import { Button } from './Button';
import styles from './Feedback.module.css';

/** Three cells filling in turn, like a reading being taken. Pass `label=""` when a parent already announces it. */
export function Spinner({
  size = 'md',
  label = 'Loading',
}: {
  size?: 'md' | 'sm';
  label?: string;
}) {
  return (
    <span
      className={`${styles.spinner} ${size === 'sm' ? styles.sm : ''}`}
      role={label ? 'status' : undefined}
      aria-label={label || undefined}
      aria-hidden={label ? undefined : true}
    >
      <span />
      <span />
      <span />
    </span>
  );
}

/** Full-area loading state for a page or panel. */
export function LoadingState({ label = 'Loading' }: { label?: string }) {
  return (
    <div className={styles.centered}>
      <Spinner label={label} />
    </div>
  );
}

/** Placeholder block while content loads. */
export function Skeleton({
  width = '100%',
  height = '1rem',
  style,
}: {
  width?: string;
  height?: string;
  style?: CSSProperties;
}) {
  return <span className={styles.skeleton} style={{ width, height, ...style }} aria-hidden />;
}

function Cells({ count = 5 }: { count?: number }) {
  return (
    <div className={styles.cells} aria-hidden>
      {Array.from({ length: count }, (_, i) => (
        <span key={i} />
      ))}
    </div>
  );
}

export function EmptyState({
  title,
  children,
  action,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <section className={styles.state}>
      <Cells />
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      {action && <div className={styles.action}>{action}</div>}
    </section>
  );
}

export function ErrorState({
  title = 'Couldn’t load this',
  message = 'The server didn’t answer. Check your connection, then try again.',
  onRetry,
  retrying = false,
}: {
  title?: string;
  message?: string;
  onRetry?: () => void;
  retrying?: boolean;
}) {
  return (
    <section className={`${styles.state} ${styles.error}`} role="alert">
      <Cells count={3} />
      <h2>{title}</h2>
      <p>{message}</p>
      {onRetry && (
        <div className={styles.action}>
          <Button onClick={onRetry} loading={retrying} icon={<RotateCw size={16} aria-hidden />}>
            Try again
          </Button>
        </div>
      )}
    </section>
  );
}

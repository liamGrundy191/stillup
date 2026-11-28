import type { ReactNode } from 'react';
import styles from './Layout.module.css';

/** The StillUp mark: three readings, the last one escalated. */
export function Logo({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden>
      <rect x="1" y="5" width="4" height="10" rx="0.5" fill="currentColor" opacity="0.55" />
      <rect x="8" y="5" width="4" height="10" rx="0.5" fill="currentColor" opacity="0.55" />
      <rect x="15" y="5" width="4" height="10" rx="0.5" fill="oklch(0.7 0.17 25)" />
      <rect
        x="14"
        y="4"
        width="6"
        height="12"
        rx="1"
        fill="none"
        stroke="oklch(0.7 0.17 25)"
        strokeWidth="1"
      />
    </svg>
  );
}

/**
 * The page frame: navy band with the brand, optional nav and actions, then the content.
 * `brand` lets you wrap the wordmark in a router `<Link to="/">`.
 */
export function AppShell({
  brand,
  nav,
  actions,
  children,
}: {
  brand?: (content: ReactNode, className: string) => ReactNode;
  nav?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const content = (
    <>
      <Logo />
      StillUp
    </>
  );
  return (
    <>
      <a href="#main" className={styles.skip}>
        Skip to content
      </a>
      <header className={styles.band}>
        <div className={styles.bandInner}>
          {brand ? (
            brand(content, styles.brand)
          ) : (
            <a href="/" className={styles.brand}>
              {content}
            </a>
          )}
          {nav && <nav className={styles.nav}>{nav}</nav>}
          {actions && <div className={styles.actions}>{actions}</div>}
        </div>
      </header>
      <main id="main" className={styles.main}>
        {children}
      </main>
    </>
  );
}

export function PageHeader({
  title,
  description,
  actions,
  back,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  /** A link back, e.g. `<Link to="/"><ArrowLeft size={14} aria-hidden /> All monitors</Link>`. */
  back?: ReactNode;
}) {
  return (
    <div className={styles.pageHeader}>
      <div className={styles.titleBlock}>
        {back && <div className={styles.back}>{back}</div>}
        <h1>{title}</h1>
        {description && <p className={styles.description}>{description}</p>}
      </div>
      {actions && <div className={styles.headerActions}>{actions}</div>}
    </div>
  );
}

/** Login / register frame: the brand above one card on a ruled ground. */
export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className={styles.narrow}>
      <div className={styles.narrowCard}>
        <div className={`${styles.brand} ${styles.narrowBrand}`}>
          <Logo />
          StillUp
        </div>
        {children}
      </div>
    </main>
  );
}

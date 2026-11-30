import styles from './Button.module.css';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'dangerSolid' | 'shell';

/** Class names for anything that should look like a button, e.g. a router `<Link>`. */
export function buttonClass(variant: ButtonVariant = 'secondary', size: 'md' | 'sm' = 'md') {
  return [styles.button, styles[variant], size === 'sm' && styles.sm].filter(Boolean).join(' ');
}

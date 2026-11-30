/**
 * Thin, typed wrappers over the m3e (Material 3 Expressive) React bindings.
 * Pages use these instead of the raw bindings so the event plumbing
 * (native DOM events from web components) lives in one place.
 *
 * Always import m3e per module — never `@m3e/react/all` — to keep bundles small.
 */
import { useId, useEffect, useRef, type CSSProperties, type MouseEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { M3eButton } from '@m3e/react/button';
import { M3eIconButton } from '@m3e/react/icon-button';
import { M3eIcon } from '@m3e/react/icon';
import { M3eTooltip } from '@m3e/react/tooltip';
import { M3eFormField } from '@m3e/react/form-field';
import { M3eSelect } from '@m3e/react/select';
import { M3eOption } from '@m3e/react/option';
import { M3eSwitch } from '@m3e/react/switch';
import { M3eDialog } from '@m3e/react/dialog';
import { M3eSegmentedButton, M3eButtonSegment } from '@m3e/react/segmented-button';
import { M3eSkeleton } from '@m3e/react/skeleton';
import { M3eLoadingIndicator } from '@m3e/react/loading-indicator';
import { M3eLinearProgressIndicator } from '@m3e/react/progress-indicator';
import { M3eSnackbar } from '@m3e/web/snackbar';
import './icons';

export type ButtonVariant = 'elevated' | 'filled' | 'tonal' | 'outlined' | 'text';

/**
 * React's useId() yields ids like ":r0:", which m3e feeds to querySelector
 * (`#:r0:` is an invalid selector). Strip the colons.
 */
function useSafeId(): string {
  return 'm3-' + useId().replace(/[^a-zA-Z0-9_-]/g, '');
}

// ---------- icon ----------

export function Icon({ name, filled = false, className }: { name: string; filled?: boolean; className?: string }) {
  return <M3eIcon name={name} filled={filled} className={className} />;
}

// ---------- buttons ----------

interface ButtonProps {
  children: ReactNode;
  variant?: ButtonVariant;
  size?: 'extra-small' | 'small' | 'medium';
  onClick?: () => void;
  disabled?: boolean;
  type?: 'button' | 'submit';
  /** Leading icon name. */
  icon?: string;
  className?: string;
  title?: string;
  /** Plain href (downloads / external). In-app navigation should use LinkButton. */
  href?: string;
  download?: boolean;
  style?: CSSProperties;
}

export function Button({
  children,
  variant = 'text',
  size = 'small',
  onClick,
  disabled = false,
  type = 'button',
  icon,
  className,
  title,
  href,
  download,
  style,
}: ButtonProps) {
  return (
    <M3eButton
      variant={variant}
      size={size}
      disabled={disabled}
      type={type}
      className={className}
      title={title}
      style={style}
      {...(href ? { href, ...(download ? { download: '' } : {}) } : {})}
      onClick={onClick ? () => !disabled && onClick() : undefined}
    >
      {icon && <M3eIcon slot="icon" name={icon} />}
      {children}
    </M3eButton>
  );
}

/** Button that navigates in-app (keeps middle-click/open-in-new-tab via href). */
export function LinkButton({ to, ...rest }: Omit<ButtonProps, 'href' | 'onClick'> & { to: string }) {
  const navigate = useNavigate();
  return (
    <span
      onClickCapture={(e: MouseEvent) => {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
        e.preventDefault();
        navigate(to);
      }}
      className="contents"
    >
      <Button {...rest} href={to} />
    </span>
  );
}

export function IconButton({
  icon,
  label,
  onClick,
  variant = 'standard',
  disabled = false,
  selected,
  href,
  className,
}: {
  icon: string;
  /** Accessible label, also shown as a tooltip. */
  label: string;
  onClick?: () => void;
  variant?: 'standard' | 'outlined' | 'filled' | 'tonal';
  disabled?: boolean;
  selected?: boolean;
  href?: string;
  className?: string;
}) {
  const id = useSafeId();
  return (
    <>
      <M3eIconButton
        id={id}
        aria-label={label}
        variant={variant}
        disabled={disabled}
        className={className}
        {...(selected !== undefined ? { toggle: true, selected } : {})}
        {...(href ? { href } : {})}
        onClick={onClick ? () => !disabled && onClick() : undefined}
      >
        <M3eIcon name={icon} />
      </M3eIconButton>
      <M3eTooltip htmlFor={id}>{label}</M3eTooltip>
    </>
  );
}

// ---------- form controls ----------

export interface SelectOption {
  value: string;
  label: string;
}

/** Single-select dropdown inside an outlined M3 form field. */
export function Select({
  label,
  value,
  options,
  onChange,
  className,
}: {
  label: string;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  className?: string;
}) {
  const id = useSafeId();
  return (
    <M3eFormField className={`density-3 ${className ?? ''}`} float-label="always" hide-subscript="always">
      <label slot="label" htmlFor={id}>
        {label}
      </label>
      <M3eSelect
        id={id}
        value={toM3(value)}
        panelClass="density-3"
        onChange={(e: Event) =>
          onChange(fromM3((e.target as HTMLElement & { value: string | null }).value))
        }
      >
        {options.map((o) => (
          <M3eOption key={o.value} value={toM3(o.value)} selected={o.value === value}>
            {o.label}
          </M3eOption>
        ))}
      </M3eSelect>
    </M3eFormField>
  );
}

// m3e treats an empty value as "nothing selected" (blank field), so options
// whose value is '' are mapped to a sentinel while inside the element.
const EMPTY_OPTION = '__empty__';
const toM3 = (v: string) => (v === '' ? EMPTY_OPTION : v);
const fromM3 = (v: string | null) => (v == null || v === EMPTY_OPTION ? '' : v);

/** Outlined M3 text field wrapping a native input (keeps native validation + IME). */
export function TextField({
  label,
  value,
  onChange,
  type = 'text',
  placeholder,
  className,
  inputClassName = '',
  autoFocus,
  min,
  hint,
  onEnter,
  onBlur,
  mono = false,
  dense = false,
  prefixIcon,
}: {
  label?: string;
  value: string;
  onChange: (v: string) => void;
  type?: 'text' | 'search' | 'number';
  placeholder?: string;
  className?: string;
  inputClassName?: string;
  autoFocus?: boolean;
  min?: number;
  hint?: string;
  onEnter?: () => void;
  onBlur?: () => void;
  mono?: boolean;
  dense?: boolean;
  prefixIcon?: string;
}) {
  const id = useSafeId();
  return (
    <M3eFormField
      className={`${dense ? 'density-3' : ''} ${className ?? ''}`}
      hide-subscript={hint ? 'never' : 'always'}
      {...(placeholder && label ? { 'float-label': 'always' } : {})}
    >
      {prefixIcon && <M3eIcon slot="prefix" name={prefixIcon} />}
      {label && (
        <label slot="label" htmlFor={id}>
          {label}
        </label>
      )}
      <input
        id={id}
        type={type}
        value={value}
        min={min}
        placeholder={placeholder}
        autoFocus={autoFocus}
        aria-label={label ? undefined : placeholder}
        className={`${mono ? 'font-mono text-xs' : ''} ${inputClassName}`}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && onEnter) {
            e.preventDefault();
            onEnter();
          }
        }}
      />
      {hint && <span slot="hint">{hint}</span>}
    </M3eFormField>
  );
}

export function Switch({
  checked,
  onChange,
  disabled = false,
  label,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <M3eSwitch
      aria-label={label}
      checked={checked}
      disabled={disabled}
      icons="selected"
      onChange={(e: Event) => onChange((e.target as HTMLElement & { checked: boolean }).checked)}
    />
  );
}

/** Single-choice segmented button. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: T; label?: string; icon?: string; title?: string }[];
  value: T;
  onChange: (v: T) => void;
  label?: string;
}) {
  return (
    <M3eSegmentedButton
      className="density-3"
      aria-label={label}
      // With icons, keep the icon visible instead of swapping it for a checkmark.
      hideSelectionIndicator={options.some((o) => o.icon)}
    >
      {options.map((o) => (
        <M3eButtonSegment
          key={o.value}
          value={o.value}
          checked={o.value === value}
          title={o.title}
          aria-label={o.label ? undefined : o.title}
          onClick={() => o.value !== value && onChange(o.value)}
        >
          {o.icon && <M3eIcon slot="icon" name={o.icon} />}
          {o.label}
        </M3eButtonSegment>
      ))}
    </M3eSegmentedButton>
  );
}

// ---------- dialog ----------

/**
 * Modal dialog. Rendered open while mounted (callers mount it conditionally,
 * as the old hand-built modals were); dismissal (ESC, backdrop, close button)
 * calls `onClose`.
 */
export function Dialog({
  header,
  children,
  actions,
  onClose,
  wide = false,
  disableClose = false,
}: {
  header: ReactNode;
  children: ReactNode;
  actions?: ReactNode;
  onClose: () => void;
  wide?: boolean;
  disableClose?: boolean;
}) {
  const ref = useRef<HTMLElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const closed = () => onCloseRef.current();
    el.addEventListener('closed', closed);
    return () => el.removeEventListener('closed', closed);
  }, []);
  return (
    <M3eDialog
      ref={ref as never}
      open
      dismissible
      disableClose={disableClose}
      style={
        {
          '--m3e-dialog-max-width': wide ? 'min(64rem, 94vw)' : 'min(40rem, 94vw)',
          '--m3e-dialog-min-width': wide ? 'min(48rem, 94vw)' : 'min(28rem, 94vw)',
        } as CSSProperties
      }
    >
      <span slot="header">{header}</span>
      {children}
      {actions && (
        <div slot="actions" className="flex justify-end gap-2">
          {actions}
        </div>
      )}
    </M3eDialog>
  );
}

// ---------- feedback ----------

export function Skeleton({
  children,
  shape = 'rounded',
  className,
}: {
  children?: ReactNode;
  shape?: 'circular' | 'rounded' | 'square' | 'auto';
  className?: string;
}) {
  const reduced =
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  return (
    <M3eSkeleton shape={shape} animation={reduced ? 'pulse' : 'wave'} className={className}>
      {children ?? <div className="h-full w-full" />}
    </M3eSkeleton>
  );
}

/** Expressive morphing-shape loading indicator for in-flight actions. */
export function LoadingIndicator({ className }: { className?: string }) {
  return <M3eLoadingIndicator className={className} aria-label="Loading" />;
}

export function LinearProgress({ value, className }: { value?: number; className?: string }) {
  return (
    <M3eLinearProgressIndicator
      className={className}
      variant="wavy"
      max={100}
      {...(value === undefined ? { mode: 'indeterminate' } : { value })}
    />
  );
}

/** Shows a transient M3 snackbar message. */
export function toast(message: string): void {
  M3eSnackbar.open(message, true, { duration: 4000 });
}

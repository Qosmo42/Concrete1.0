import type { AnchorHTMLAttributes, ButtonHTMLAttributes, MouseEvent } from "react";

type Variant = "primary" | "secondary" | "quiet" | "destructive";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  /** Shows a spinner and ignores presses, including Enter in a form. Focus stays where it is. */
  busy?: boolean;
};

export function Button({
  variant = "secondary",
  busy = false,
  type = "button",
  className = "",
  onClick,
  children,
  ...rest
}: ButtonProps) {
  function handleClick(event: MouseEvent<HTMLButtonElement>) {
    // Safari does not focus a clicked button, so a dialog would have nowhere to return focus to.
    event.currentTarget.focus({ preventScroll: true });
    if (busy) event.preventDefault();
    else onClick?.(event);
  }
  return (
    <button
      {...rest}
      type={type}
      className={`button ${className}`}
      data-variant={variant}
      aria-disabled={busy || undefined}
      onClick={handleClick}
    >
      {busy && <span className="spinner" aria-hidden="true" />}
      {children}
    </button>
  );
}

type ButtonLinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & { variant?: Variant };

export function ButtonLink({ variant = "secondary", className = "", ...rest }: ButtonLinkProps) {
  return <a {...rest} className={`button ${className}`} data-variant={variant} />;
}

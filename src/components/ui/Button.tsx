import Link from "next/link";
import type { ButtonHTMLAttributes, ComponentProps } from "react";

const variants = {
  primary: "bg-ball-fill text-chalk hover:bg-ball-fill-hover",
  secondary: "border border-control text-chalk hover:bg-board-raised",
  quiet: "text-chalk underline underline-offset-4 decoration-control hover:decoration-chalk",
};

type Style = { variant?: keyof typeof variants; full?: boolean; compact?: boolean; className?: string };

function styles({ variant = "primary", full, compact, className = "" }: Style) {
  return `inline-flex min-h-12 items-center justify-center gap-2 rounded-md font-semibold disabled:cursor-not-allowed disabled:bg-board-raised disabled:text-muted ${variants[variant]} ${variant === "quiet" ? "" : compact ? "px-3" : "px-5"} ${full ? "w-full" : ""} ${className}`;
}

export function Button({ variant, full, compact, className, type = "button", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & Style) {
  return <button type={type} className={styles({ variant, full, compact, className })} {...props} />;
}

export function ButtonLink({ variant, full, compact, className, ...props }: ComponentProps<typeof Link> & Style) {
  return <Link className={styles({ variant, full, compact, className })} {...props} />;
}

"use client";

import { Toast as T } from "radix-ui";
import type { ReactNode } from "react";

type Props = { open: boolean; onOpenChange: (open: boolean) => void; message: string; action?: { label: string; onClick: () => void } };

/** One notification area for the whole app, so screen readers find a single region. */
export function ToastProvider({ children }: { children: ReactNode }) {
  return (
    <T.Provider duration={6000}>
      {children}
      <T.Viewport className="fixed inset-x-4 bottom-32 z-60 flex flex-col gap-2 md:bottom-4 md:left-auto md:w-96" />
    </T.Provider>
  );
}

export function Toast({ open, onOpenChange, message, action }: Props) {
  return (
    <T.Root open={open} onOpenChange={onOpenChange} className="overlay-in flex items-center justify-between gap-4 rounded-md bg-chalk px-4 py-2 text-ground ring-4 ring-ground">
      <T.Title className="font-medium">{message}</T.Title>
      {action && (
        <T.Action altText={action.label} onClick={action.onClick} className="min-h-11 px-2 font-semibold underline underline-offset-4">
          {action.label}
        </T.Action>
      )}
    </T.Root>
  );
}

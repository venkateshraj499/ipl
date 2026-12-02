"use client";

import { Dialog } from "radix-ui";
import type { ReactNode } from "react";

type Props = {
  trigger?: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  title: string;
  description: string;
  children: ReactNode;
};

/** Bottom sheet on phones, side panel from 768px. */
export function Sheet({ trigger, open, onOpenChange, title, description, children }: Props) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      {trigger && <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>}
      <Dialog.Portal>
        <Dialog.Overlay className="overlay-in fixed inset-0 z-40 bg-ground/80" />
        <Dialog.Content className="sheet-in fixed inset-x-0 bottom-0 z-50 max-h-[88dvh] overflow-y-auto rounded-t-md border-t border-rule bg-board p-5 md:inset-y-0 md:left-auto md:right-0 md:max-h-none md:w-[26rem] md:rounded-none md:border-l md:border-t-0">
          <div className="flex items-start justify-between gap-4">
            <Dialog.Title className="font-display text-3xl font-semibold">{title}</Dialog.Title>
            <Dialog.Close className="min-h-11 px-2 text-muted underline underline-offset-4 hover:text-chalk">Close</Dialog.Close>
          </div>
          <Dialog.Description className="mt-1 text-muted">{description}</Dialog.Description>
          <div className="mt-5">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

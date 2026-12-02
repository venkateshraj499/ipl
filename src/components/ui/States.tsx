"use client";

import type { ReactNode } from "react";
import { GameError } from "@/lib/api/GameApi";
import { Button, ButtonLink } from "./Button";

export function Notice({ title, children, action }: { title: string; children: ReactNode; action: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-5 py-16">
      <h1 className="text-5xl">{title}</h1>
      <div className="max-w-prose text-muted">{children}</div>
      {action}
    </div>
  );
}

export function LoadError({ title, onRetry, error }: { title: string; onRetry: () => void; error?: unknown }) {
  if (error instanceof GameError && error.code === "notFound") {
    return <Notice title="Nothing here" action={<ButtonLink href="/" variant="secondary">Back to Home</ButtonLink>}>{error.message}</Notice>;
  }
  return <Notice title={title} action={<Button onClick={onRetry}>Try again</Button>}>Check your connection, then try again.</Notice>;
}

export function LoadingRows({ label, rows = 4 }: { label: string; rows?: number }) {
  return (
    <div role="status" className="flex flex-col gap-3 py-8">
      <span className="sr-only">{label}</span>
      <div className="h-12 w-64 max-w-full rounded-md bg-board" />
      {Array.from({ length: rows }, (_, i) => <div key={i} className="h-24 rounded-md bg-board" />)}
    </div>
  );
}

export function OpenMatch({ id }: { id: string }) {
  return (
    <Notice title="You have a match to finish" action={<ButtonLink href={`/match/${id}`}>Return to your match</ButtonLink>}>
      Your title match is still going. You can challenge again once it’s over.
    </Notice>
  );
}

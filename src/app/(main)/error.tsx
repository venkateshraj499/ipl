"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/Button";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <div className="flex flex-col items-start gap-5 py-16">
      <h1 className="text-5xl">Something broke</h1>
      <p className="text-muted">Your XI and matches are saved. Try loading this screen again.</p>
      <Button onClick={retry}>Try again</Button>
    </div>
  );
}

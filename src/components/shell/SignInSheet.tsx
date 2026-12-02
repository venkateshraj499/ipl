"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { useGame } from "@/lib/api/GameProvider";

type Props = { open: boolean; onOpenChange: (open: boolean) => void; next?: string };

export function SignInSheet({ open, onOpenChange, next }: Props) {
  const { api } = useGame();
  const router = useRouter();
  const [step, setStep] = useState<"choose" | "name">("choose");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  function change(o: boolean) {
    if (!o) {
      setStep("choose");
      setError(null);
    }
    onOpenChange(o);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const clean = name.trim();
    if (clean.length < 2) {
      setError("Enter at least 2 characters.");
      return;
    }
    setSaving(true);
    try {
      await api.signIn(clean);
      change(false);
      if (next) router.push(next);
    } catch {
      setError("Sign-in didn’t go through. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet
      open={open}
      onOpenChange={change}
      title={step === "choose" ? "Sign in to challenge" : "Choose your name"}
      description={step === "choose" ? "We save your title, attempts and defences to your account." : "Other players see this name if you win the crown."}
    >
      {step === "choose" ? (
        <div className="flex flex-col gap-3">
          <Button full onClick={() => setStep("name")}>Continue with Google</Button>
          <ButtonLink full variant="secondary" href="/practice" onClick={() => change(false)}>Practise as guest</ButtonLink>
          <p className="text-sm text-muted">Preview version: no Google account is used.</p>
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="flex flex-col gap-3">
          <label htmlFor="display-name" className="font-medium">Display name</label>
          <input
            id="display-name"
            value={name}
            onChange={(e) => { setName(e.target.value); setError(null); }}
            maxLength={20}
            autoFocus
            autoComplete="nickname"
            aria-invalid={error !== null}
            aria-describedby={error ? "name-error" : undefined}
            className="min-h-12 rounded-md border border-control bg-ground px-4"
          />
          {error && <p id="name-error" role="alert" className="text-ball-text">{error}</p>}
          <Button full type="submit" disabled={saving}>{saving ? "Saving…" : next ? "Save and build my XI" : "Save name"}</Button>
        </form>
      )}
    </Sheet>
  );
}

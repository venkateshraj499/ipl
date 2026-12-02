import { ButtonLink } from "@/components/ui/Button";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-6xl flex-col items-start justify-center gap-5 px-4 sm:px-6">
      <p aria-hidden className="font-display text-9xl font-bold leading-none text-muted">404</p>
      <h1 className="text-5xl">No such page</h1>
      <p className="text-muted">The address may have changed, or the link is wrong.</p>
      <ButtonLink href="/">Back to Home</ButtonLink>
    </main>
  );
}

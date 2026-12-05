import { fitOf, type Fit, type GroundFit } from "@/lib/match/fit";
import { GROUNDS, groundOf, type GroundId } from "@/lib/match/grounds";

/** A small mark for grounds: a pitch strip between two sets of stumps. */
export function PitchIcon({ className = "size-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
      <rect x="5" y="1.5" width="6" height="13" rx="1" />
      <path d="M6.5 4h3M6.5 12h3" />
    </svg>
  );
}

/** "At the Dust Bowl · Par 164", plus a note on the Dew Ground. */
export function groundLine(id: GroundId | null): string {
  if (!id) return "Neutral ground";
  const g = groundOf(id);
  return `At the ${g.name} · Par ${g.par}${id === "dew" ? " · Dew expected" : ""}`;
}

/** The ground a match is played on, in one line. */
export function GroundLine({ id, className = "" }: { id: GroundId | null; className?: string }) {
  return (
    <p className={`flex items-center gap-2 ${className}`}>
      <PitchIcon className="size-4 shrink-0 text-muted" />
      <span>{groundLine(id)}</span>
    </p>
  );
}

/** A ground's name as a small pill, for lists like the Hall of Fame. */
export function GroundChip({ id }: { id: GroundId }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-rule px-2.5 py-0.5 text-sm text-muted">
      <PitchIcon className="size-3.5" />
      {groundOf(id).name}
    </span>
  );
}

/** What a ground is like. */
export function GroundFacts({ id }: { id: GroundId }) {
  const g = groundOf(id);
  return (
    <div className="flex flex-col gap-1">
      <p className="text-sm text-muted">{g.like} · Par {g.par}</p>
      <p>{g.about}</p>
    </div>
  );
}

const FIT_TEXT: Record<Fit, string> = { suits: "Suits your XI", ok: "OK for your XI", poor: "Doesn’t suit your XI" };
const FIT_CLASS: Record<Fit, string> = { suits: "border-boundary text-boundary", ok: "border-rule text-muted", poor: "border-ball-text text-ball-text" };

/** How well a ground suits the user's XI. */
export function FitChip({ fit }: { fit: Fit }) {
  return <span className={`inline-block shrink-0 rounded-full border px-2.5 py-0.5 text-sm font-medium ${FIT_CLASS[fit]}`}>{FIT_TEXT[fit]}</span>;
}

type PickerProps = {
  legend: string;
  value: GroundId | null;
  onChange: (g: GroundId) => void;
  /** Runs a match better or worse than average, per ground. Null while it's being worked out; undefined to show none. */
  fit?: GroundFit | null;
  /** A ground that can't be picked, and why. */
  banned?: { id: GroundId; reason: string } | null;
};

/** One ground from the five, as radio cards. */
export function GroundPicker({ legend, value, onChange, fit, banned }: PickerProps) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="pb-2 font-display text-2xl font-semibold">{legend}</legend>
      {fit === null && <p role="status" className="text-sm text-muted">Playing your XI on every ground to see what suits it…</p>}
      {GROUNDS.map((g) => {
        const off = banned?.id === g.id;
        return (
          <label
            key={g.id}
            className={`flex min-h-16 items-start gap-3 rounded-md border px-4 py-3 ${off ? "cursor-not-allowed border-rule opacity-60" : `cursor-pointer ${value === g.id ? "border-chalk bg-board" : "border-control hover:bg-board"}`} has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-chalk`}
          >
            <input type="radio" name={legend} value={g.id} checked={value === g.id} disabled={off} onChange={() => onChange(g.id)} className="mt-1 size-5 shrink-0 accent-chalk" />
            <span className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <span className="font-semibold">{g.name}</span>
                {fit && !off && <FitChip fit={fitOf(fit[g.id])} />}
              </span>
              <span className="text-sm text-muted">{off ? banned!.reason : `${g.like} · Par ${g.par} · Helps ${g.helps}`}</span>
              {!off && <span className="text-sm">{g.about}</span>}
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}

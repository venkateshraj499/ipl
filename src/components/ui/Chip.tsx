"use client";

type Props = { label: string; selected: boolean; onClick: () => void };

export function Chip({ label, selected, onClick }: Props) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`min-h-11 min-w-11 shrink-0 whitespace-nowrap rounded-full border px-4 font-medium ${
        selected ? "border-chalk bg-chalk text-ground" : "border-control text-chalk hover:bg-board-raised"
      }`}
    >
      {label}
    </button>
  );
}

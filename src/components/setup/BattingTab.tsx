"use client";

import { closestCenter, DndContext, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { arrayMove, SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { useLayoutEffect, useRef, useState } from "react";
import { bandOf } from "@/lib/rules/lineup";
import type { Player } from "@/lib/types";

type Props = { order: string[]; byId: Map<string, Player>; onChange: (order: string[]) => void; keeper: string | null; onKeeper: (id: string) => void };

const PHASE = ["Powerplay", "Middle", "Death"];

function Grip() {
  return (
    <svg viewBox="0 0 12 18" className="h-5 w-3" fill="currentColor" aria-hidden>
      {[3, 9, 15].flatMap((y) => [2.5, 9.5].map((x) => <circle key={`${x}${y}`} cx={x} cy={y} r="1.6" />))}
    </svg>
  );
}
const Arrow = ({ up }: { up?: boolean }) => (
  <svg viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={up ? "M4 12.5l6-6 6 6" : "M4 7.5l6 6 6-6"} />
  </svg>
);

function Row({ player: p, slot, last, keeps, onMove }: { player: Player; slot: number; last: number; keeps: boolean; onMove: (to: number, from: "up" | "down") => void }) {
  const { listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: p.id });
  const away = Math.abs(p.position - (slot + 1)) >= 2.5;
  const arrow = (dir: "up" | "down") => {
    const end = dir === "up" ? slot === 0 : slot === last;
    return (
      <button
        type="button"
        id={`${dir}-${p.id}`}
        aria-disabled={end}
        aria-label={`Move ${p.name} ${dir}`}
        onClick={() => !end && onMove(slot + (dir === "up" ? -1 : 1), dir)}
        className={`grid size-11 shrink-0 place-items-center rounded-md ${end ? "text-rule" : "text-chalk hover:bg-board-raised"}`}
      >
        <Arrow up={dir === "up"} />
      </button>
    );
  };
  return (
    <li
      ref={setNodeRef}
      style={{ transform: transform ? `translate3d(0, ${transform.y}px, 0)` : undefined, transition }}
      className={`flex h-16 items-center rounded-md ${isDragging ? "relative z-10 bg-board-raised outline-2 outline-control" : "bg-board"}`}
    >
      <span ref={setActivatorNodeRef} {...listeners} title="Drag to move" className="grid h-full w-9 shrink-0 cursor-grab touch-none place-items-center text-muted active:cursor-grabbing sm:w-11">
        <Grip />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{p.name}{keeps && <><span aria-hidden> †</span><span className="sr-only">, wicketkeeper</span></>}</span>
        <span className="block truncate text-sm text-muted">
          <span className="sm:hidden">{p.hand === "L" ? "Left-hander" : "Right-hander"} · bat {p.bat}</span>
          <span className="hidden sm:inline">{p.hand === "L" ? "Left-handed" : "Right-handed"}</span>
          {away && <span className="text-chalk">, usually bats {Math.round(p.position)}</span>}
        </span>
      </span>
      {p.batPhase.map((r, i) => (
        <span key={i} className="hidden w-20 text-right font-display text-xl font-semibold sm:block">
          <span className="sr-only">{PHASE[i]} </span>{r}
        </span>
      ))}
      <span className="flex pl-1 sm:pl-6 sm:pr-1">{arrow("up")}{arrow("down")}</span>
    </li>
  );
}

/** Who keeps wicket. Only a choice when the XI has more than one keeper. */
function KeeperPick({ order, byId, keeper, onKeeper }: Pick<Props, "order" | "byId" | "keeper" | "onKeeper">) {
  const keepers = order.map((id) => byId.get(id)!).filter((p) => p.keeper);
  if (keepers.length < 2) return keepers[0] ? <p className="mt-4 text-muted">† Wicketkeeper: <span className="text-chalk">{keepers[0].name}</span></p> : null;
  return (
    <fieldset className="mt-5">
      <legend className="font-display text-xl font-semibold">Wicketkeeper</legend>
      <p className="text-sm text-muted">The others field. A specialist keeper takes more catches and stumpings.</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {keepers.map((p) => (
          <label key={p.id} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-rule px-3 has-[:checked]:border-chalk has-[:checked]:bg-board-raised has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-control">
            <input type="radio" name="keeper" value={p.id} checked={keeper === p.id} onChange={() => onKeeper(p.id)} className="size-4 accent-chalk" />
            {p.name}{p.career.stumpings ? <span className="text-sm text-muted">{p.career.stumpings} IPL stumpings</span> : null}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function BattingTab({ order, byId, onChange, keeper, onKeeper }: Props) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));
  const [said, setSaid] = useState("");
  const refocus = useRef<string | null>(null);

  // Reordering moves the pressed button in the page, which drops focus.
  useLayoutEffect(() => {
    if (refocus.current) document.getElementById(refocus.current)?.focus();
    refocus.current = null;
  }, [order]);

  function move(from: number, to: number) {
    const p = byId.get(order[from]!)!;
    setSaid(`${p.name} now bats ${to + 1}`);
    onChange(arrayMove(order, from, to));
  }
  function onDragEnd({ active, over }: DragEndEvent) {
    if (over && active.id !== over.id) move(order.indexOf(String(active.id)), order.indexOf(String(over.id)));
  }

  return (
    <div className="max-w-3xl">
      <p role="status" className="sr-only">{said}</p>
      <div aria-hidden className="hidden h-7 pr-[7.25rem] text-sm text-muted sm:flex">
        <span className="flex-1 pl-28">Batter</span>
        {PHASE.map((n) => <span key={n} className="w-20 text-right">{n}</span>)}
      </div>
      <div className="grid grid-cols-[4.25rem_1fr] gap-x-2 sm:grid-cols-[5.5rem_1fr]">
        <ol aria-hidden className="flex flex-col gap-1">
          {order.map((_, i) => (
            <li key={i} className={`flex h-16 items-center gap-2 ${i > 0 && bandOf(i) !== bandOf(i - 1) ? "border-t border-control" : ""}`}>
              <span className="w-6 text-right font-display text-2xl font-semibold">{i + 1}</span>
              <span className="text-xs text-muted">{i === 0 || bandOf(i) !== bandOf(i - 1) ? bandOf(i) : ""}</span>
            </li>
          ))}
        </ol>
        <DndContext id="batting" sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={order} strategy={verticalListSortingStrategy}>
            <ol aria-label="Batting order" className="flex min-w-0 flex-col gap-1">
              {order.map((id, i) => (
                <Row key={id} player={byId.get(id)!} slot={i} last={order.length - 1} keeps={id === keeper} onMove={(to, dir) => { refocus.current = `${dir}-${id}`; move(i, to); }} />
              ))}
            </ol>
          </SortableContext>
        </DndContext>
      </div>
      <KeeperPick order={order} byId={byId} keeper={keeper} onKeeper={onKeeper} />
    </div>
  );
}

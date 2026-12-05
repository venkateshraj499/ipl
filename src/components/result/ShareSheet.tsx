"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { LIVE } from "@/lib/backend";
import type { Match } from "@/lib/types";
import { drawShareCard, FORMATS, shareHeadline, type Format } from "./shareCard";

type Props = { match: Match; open: boolean; onOpenChange: (open: boolean) => void };

export function ShareSheet({ match, open, onOpenChange }: Props) {
  const [format, setFormat] = useState<Format>("square");
  const [said, setSaid] = useState("");
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Share this match" description="An image with the result, the scores and both teams.">
      <div className="flex flex-col gap-4">
        <div role="group" aria-label="Image shape" className="flex rounded-md border border-control">
          {(Object.keys(FORMATS) as Format[]).map((f) => (
            <button key={f} type="button" aria-pressed={format === f} onClick={() => setFormat(f)} className={`min-h-11 flex-1 rounded-sm font-semibold ${format === f ? "bg-chalk text-ground" : "hover:bg-board-raised"}`}>
              {FORMATS[f].name}
            </button>
          ))}
        </div>
        <Card key={format} match={match} format={format} onSay={setSaid} />
        <p role="status" className="min-h-6 text-sm">{said}</p>
      </div>
    </Sheet>
  );
}

function Card({ match, format, onSay }: { match: Match; format: Format; onSay: (s: string) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  const { title, line } = shareHeadline(match);
  // Practice is kept on the player's own device, so its link goes to the game instead.
  const link = () => (match.kind === "title" ? `${location.origin}/result/${match.id}` : location.origin);
  const hook = match.kind === "title" && match.log!.result!.winner === "challenger" ? "Think you can take it back?" : "Think you can take the crown?";
  const text = `${title} ${line}.`;
  const message = () => `${text} ${hook} ${link()}`;
  const file = `cricket-crown-${match.id}-${format}.png`;

  useEffect(() => {
    let live = true;
    if (canvas.current) void drawShareCard(canvas.current, match, format).then(() => live && setReady(true), () => live && onSay("The image couldn’t be made on this device. You can still copy the link."));
    return () => void (live = false);
  }, [match, format, onSay]);

  const blob = () => new Promise<Blob>((ok, no) => canvas.current!.toBlob((b) => (b ? ok(b) : no(new Error("No image"))), "image/png"));

  async function share() {
    try {
      const image = new File([await blob()], file, { type: "image/png" });
      if (navigator.canShare?.({ files: [image] })) await navigator.share({ files: [image], text: message() });
      else if (navigator.share) await navigator.share({ text: `${text} ${hook}`, url: link() });
      else await copy();
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) onSay("Sharing didn’t work. Try downloading the image.");
    }
  }
  async function download() {
    try {
      const url = URL.createObjectURL(await blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = file;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      onSay("Image downloaded.");
    } catch {
      onSay("The image couldn’t be downloaded.");
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(link());
      onSay("Link copied.");
    } catch {
      onSay(`Copy this link: ${link()}`);
    }
  }

  return (
    <>
      <canvas ref={canvas} role="img" aria-label={`${text} Both teams are listed.`} width={FORMATS[format].width} height={FORMATS[format].height} className={`h-auto w-full rounded-md border border-rule ${ready ? "" : "bg-ground"}`} />
      <Button full disabled={!ready} onClick={share}>Share</Button>
      <div className="flex gap-2">
        <Button variant="secondary" compact className="flex-1" disabled={!ready} onClick={download}>Download image</Button>
        <Button variant="secondary" compact className="flex-1" onClick={copy}>Copy link</Button>
      </div>
      {!LIVE && <p className="text-sm text-muted">Preview version: the link only opens on this device.</p>}
      {LIVE && match.kind === "practice" && <p className="text-sm text-muted">Practice matches stay on this device, so the link opens the game.</p>}
    </>
  );
}

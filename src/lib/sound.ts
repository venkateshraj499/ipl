// Short synthesised sounds, so there are no audio files to load.
let ctx: AudioContext | null = null;

function burst(from: number, ms: number, frequency: number, gain: number) {
  const c = ctx!;
  const n = Math.floor((c.sampleRate * ms) / 1000);
  const buffer = c.createBuffer(1, n, c.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < n; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2;
  const src = c.createBufferSource();
  src.buffer = buffer;
  const filter = c.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = frequency;
  filter.Q.value = 0.8;
  const g = c.createGain();
  g.gain.value = gain;
  src.connect(filter).connect(g).connect(c.destination);
  src.start(c.currentTime + from);
}

export function play(kind: "bat" | "four" | "six" | "wicket" | "win") {
  try {
    ctx ??= new AudioContext();
    void ctx.resume();
    if (kind === "bat") return burst(0, 45, 1800, 0.25);
    if (kind === "wicket") {
      burst(0, 120, 700, 0.6);
      return burst(0.08, 900, 500, 0.18);
    }
    burst(0, 55, 1600, 0.5);
    burst(0.06, kind === "four" ? 900 : kind === "six" ? 1500 : 2600, 1100, kind === "four" ? 0.14 : 0.22);
  } catch {
    // No audio available: play on silently.
  }
}

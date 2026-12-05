export const steps = [
  ["Build", "Pick 11 players from IPL history with ₹100 crore. The champion’s 11 are off limits."],
  ["Challenge", "Play one T20 match against the champion. Watch it, or make the key calls yourself."],
  ["Reign", "Win and you’re No. 1. Pick the ground you defend on, a new one each reign, and your team takes on everyone who comes next."],
] as const;

export function HowItWorks() {
  return (
    <section aria-labelledby="how">
      <h2 id="how" className="mb-4 text-3xl">How to take the crown</h2>
      <ol className="grid gap-6 md:grid-cols-3 md:gap-0 md:divide-x md:divide-rule">
        {steps.map(([name, text], i) => (
          <li key={name} className="flex gap-4 md:px-6 md:first:pl-0 md:last:pr-0">
            <span aria-hidden className="font-display text-5xl font-bold leading-none text-muted">{i + 1}</span>
            <div>
              <h3 className="text-2xl">{name}</h3>
              <p className="mt-1 text-muted">{text}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

import { TOWNS } from "../../core/towns";

const ROWS = [
  ["Checked", "9 pm every evening"],
  ["Forecasts", "Two, for your town"],
  ["Your limit", "34 °C to start, change it any time"],
  ["Towns", `${TOWNS.length} across Nigeria`],
  ["Price", "Free"],
  ["Account", "None needed, no wallet"],
];

// The plain facts: label on the left, value on the right, hairlines between rows.
export function Facts() {
  return (
    <section className="facts" aria-labelledby="facts-h">
      <h2 id="facts-h">What you get</h2>
      <dl>
        {ROWS.map(([k, v]) => (
          <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
        ))}
      </dl>
    </section>
  );
}

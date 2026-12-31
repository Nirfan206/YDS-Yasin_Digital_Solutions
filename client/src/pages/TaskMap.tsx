import { useMemo, useState, useRef } from "react";
import { useInView } from "motion/react";
import "./taskMap.css";

type Item = { agent?: { agentKey: string; name: string }; status: string };
const order = [
  "QUEUED",
  "RUNNING",
  "WAITING_APPROVAL",
  "SUCCEEDED",
  "FAILED",
  "CANCELLED",
];
const display = (state: string) => state.replace(/_/g, " ").toLowerCase();

export function TaskMap({ tasks }: { tasks: Item[] }) {
  const [selected, select] = useState<string | null>(null);
  const root = useRef<HTMLElement>(null);
  const visible = useInView(root);
  const { agents, states } = useMemo(() => {
    const groups = new Map<
      string,
      { name: string; key: string; counts: Map<string, number> }
    >();
    const stages = new Set<string>();
    for (const task of tasks) {
      const key = task.agent?.agentKey ?? "";
      if (!groups.has(key))
        groups.set(key, {
          key,
          name: task.agent?.name ?? "Unassigned",
          counts: new Map(),
        });
      const counts = groups.get(key)!.counts;
      counts.set(task.status, (counts.get(task.status) ?? 0) + 1);
      stages.add(task.status);
    }
    return {
      agents: Array.from(groups.values()),
      states: Array.from(stages).sort(
        (a, b) => order.indexOf(a) - order.indexOf(b),
      ),
    };
  }, [tasks]);
  if (!agents.length) return null;
  const active = agents.find((a) => a.key === selected);
  const height = Math.max(agents.length, states.length, 3) * 52;
  const position = (i: number, n: number) => ((i + 0.5) * height) / n;
  return (
    <section
      className={"task-map" + (visible ? " in-view" : "")}
      ref={root}
      aria-label="Agent task distribution"
    >
      <div className="row">
        <h2>Agent activity</h2>
        <small>
          Current page · {tasks.length} {tasks.length === 1 ? "task" : "tasks"}
        </small>
      </div>
      <p className="muted">
        Select an agent to isolate its assignments. Lines show task status at
        the last refresh.
      </p>
      <div className="routes-chart" style={{ height }}>
        <div className="agents">
          {agents.map((a) => (
            <button
              key={a.key}
              type="button"
              aria-pressed={active === a}
              title={a.name}
              onClick={() => select(active === a ? null : a.key)}
            >
              <i
                aria-hidden
                className={a.counts.has("RUNNING") ? "running" : ""}
              />
              <span>{a.name}</span>
            </button>
          ))}
        </div>
        <svg
          aria-hidden
          viewBox={"0 0 400 " + height}
          preserveAspectRatio="none"
        >
          {agents.map((a, i) =>
            states.map((state, j) => {
              const count = a.counts.get(state);
              if (!count) return null;
              const y = position(i, agents.length),
                z = position(j, states.length);
              const muted = active && active !== a;
              return (
                <path
                  key={JSON.stringify([a.key, state])}
                  d={`M0 ${y} C180 ${y} 220 ${z} 400 ${z}`}
                  vectorEffect="non-scaling-stroke"
                  strokeWidth={1 + Math.log2(count)}
                  className={
                    muted
                      ? "muted-path"
                      : state === "RUNNING"
                        ? "flow"
                        : state === "FAILED"
                          ? "fault"
                          : ""
                  }
                />
              );
            }),
          )}
        </svg>
        <div className="destinations" aria-live="polite">
          {states.map((state) => {
            const count = (active ? [active] : agents).reduce(
              (sum, a) => sum + (a.counts.get(state) ?? 0),
              0,
            );
            return (
              <div key={state} className={count ? "" : "muted"}>
                <b key={count}>{count}</b> {display(state)}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

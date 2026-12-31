import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { Loading, ErrorBox, useLoad, useToast, Badge } from "../ui";
import { Celebrations, current, Occasion } from "./Experience";
type Settings = { now: number; revision: string | null; events: Occasion[] };
const endpoint = "/admin/experience";
const paths = [
  "*",
  "/",
  "/services",
  "/projects",
  "/about",
  "/company",
  "/blog",
  "/internships",
  "/careers",
  "/products",
  "/contact",
  "/quote",
  "/academy",
];
const ist = (value: string) =>
  new Date(Date.parse(value) + 19800000).toISOString().slice(0, 19);
export function Manage() {
  const { data, error, loading, reload } = useLoad(() =>
    api<Settings>(endpoint),
  );
  const [draft, set] = useState<Occasion | null>(null),
    [busy, lock] = useState(false),
    [preview, show] = useState(false);
  const [now, clock] = useState(0);
  const toast = useToast();
  useEffect(() => {
    if (!data) return;
    const start = performance.now();
    clock(data.now);
    const id = setInterval(
      () => clock(data.now + performance.now() - start),
      1000,
    );
    return () => clearInterval(id);
  }, [data]);
  if (loading) return <Loading />;
  if (!data || error) return <ErrorBox text={error} />;
  const { events, revision } = data;
  const update = (props: Partial<Occasion>) =>
    set(draft ? { ...draft, ...props } : null);
  function edit(e: Occasion) {
    set(e);
    show(false);
  }
  async function save(rows: Occasion[]) {
    if (busy) return;
    lock(true);
    try {
      await api(endpoint, { method: "PUT", body: { events: rows, revision } });
      set(null);
      window.dispatchEvent(new Event("yds-schedule"));
      toast("Schedule saved");
      reload();
    } catch (e) {
      toast((e as Error).message, "err");
    } finally {
      lock(false);
    }
  }
  function store(e: Occasion) {
    return save([...events.filter((row) => row.id !== e.id), e]);
  }
  return (
    <section className="block">
      <div className="container">
        <Link to="/admin">← Admin console</Link>
        <h1>Global Experience</h1>
        <p>
          Homepage theme · {current(events, now, "/")?.name || "Default YDS"} ·
          All times in Asia/Kolkata
        </p>
        <fieldset disabled={busy} style={{ border: 0, padding: 0 }}>
          <div className="row">
            <button
              className="btn primary"
              onClick={() =>
                edit({
                  name: "",
                  id: crypto.randomUUID(),
                  start: new Date(now).toISOString(),
                  end: new Date(now + 86400000).toISOString(),
                  theme: "newyear",
                  priority: 50,
                  enabled: false,
                  announcement: "",
                  routes: ["*"],
                  intensity: "medium",
                  reduced: "static",
                  decorations: true,
                })
              }
            >
              New event
            </button>
            <button
              className="btn"
              onClick={() =>
                confirm(
                  "Disable every published event, including future ones?",
                ) && save(events.map((e) => ({ ...e, enabled: false })))
              }
            >
              Restore default
            </button>
          </div>
          {draft && (
            <form
              className="f card"
              style={{ marginBlock: 18 }}
              onSubmit={(e) => {
                e.preventDefault();
                const enabled =
                  (e.nativeEvent as SubmitEvent).submitter?.getAttribute(
                    "value",
                  ) === "publish";
                if (
                  draft.enabled &&
                  !enabled &&
                  !confirm("Unpublish this event and save as a draft?")
                )
                  return;
                void store({ ...draft, enabled });
              }}
            >
              <label>
                Event name
                <input
                  required
                  maxLength={80}
                  value={draft.name}
                  onChange={(e) => update({ name: e.target.value })}
                />
              </label>
              {(["start", "end"] as const).map((k) => (
                <label key={k}>
                  {k === "start" ? "Start" : "End"} (IST)
                  <input
                    required
                    type="datetime-local"
                    step="1"
                    value={draft[k] ? ist(draft[k]) : ""}
                    onChange={(e) => {
                      const v = e.target.value;
                      update({
                        [k]: v
                          ? v + (v.length === 16 ? ":00" : "") + "+05:30"
                          : "",
                      });
                    }}
                  />
                </label>
              ))}
              <label>
                Theme
                <select
                  value={draft.theme}
                  onChange={(e) =>
                    update({ theme: e.target.value as Occasion["theme"] })
                  }
                >
                  <option value="newyear">New Year</option>
                  <option value="pongal">Pongal</option>
                </select>
              </label>
              <label>
                Priority (highest wins)
                <input
                  type="number"
                  min={0}
                  max={100}
                  required
                  value={draft.priority}
                  onChange={(e) => update({ priority: Number(e.target.value) })}
                />
              </label>
              <label>
                Announcement
                <input
                  maxLength={140}
                  value={draft.announcement}
                  onChange={(e) => update({ announcement: e.target.value })}
                />
              </label>
              <label className="row">
                <input
                  style={{ width: 20 }}
                  type="checkbox"
                  checked={draft.decorations}
                  onChange={(e) => update({ decorations: e.target.checked })}
                />
                Show decorations
              </label>
              <label>
                Intensity
                <select
                  value={draft.intensity}
                  onChange={(e) =>
                    update({
                      intensity: e.target.value as Occasion["intensity"],
                    })
                  }
                >
                  <option>low</option>
                  <option>medium</option>
                  <option>high</option>
                </select>
              </label>
              <label>
                Reduced motion
                <select
                  value={draft.reduced}
                  onChange={(e) =>
                    update({ reduced: e.target.value as Occasion["reduced"] })
                  }
                >
                  <option value="static">Still decorations</option>
                  <option value="off">No decorations</option>
                </select>
              </label>
              <label>
                Target pages (select one or more)
                <select
                  multiple
                  required
                  size={6}
                  value={draft.routes}
                  onChange={(e) =>
                    update({
                      routes: Array.from(
                        e.target.selectedOptions,
                        (o) => o.value,
                      ),
                    })
                  }
                >
                  {paths.map((p) => (
                    <option key={p} value={p}>
                      {p === "*" ? "All public pages" : p}
                    </option>
                  ))}
                </select>
              </label>
              {preview && <Celebrations event={draft} preview />}
              <div className="row">
                <button
                  type="button"
                  className="btn"
                  onClick={() => show(!preview)}
                >
                  Preview
                </button>
                <button className="btn primary" value="publish">
                  Publish
                </button>
                <button className="btn" value="draft">
                  Save disabled
                </button>
                <button type="button" className="btn" onClick={() => set(null)}>
                  Cancel
                </button>
              </div>
            </form>
          )}
          {events.map((e) => (
            <article key={e.id} className="card" style={{ marginTop: 14 }}>
              <h2>{e.name}</h2>
              <Badge>
                {!e.enabled
                  ? "Disabled"
                  : now < Date.parse(e.start)
                    ? "Scheduled"
                    : now >= Date.parse(e.end)
                      ? "Expired"
                      : "Active window"}
              </Badge>
              <p>
                {ist(e.start).replace("T", " ")} –{" "}
                {ist(e.end).replace("T", " ")} · {e.routes.join(", ")}
              </p>
              <div className="row">
                <button className="btn" onClick={() => edit(e)}>
                  Edit
                </button>
                <button
                  className="btn"
                  onClick={() => store({ ...e, enabled: !e.enabled })}
                >
                  {e.enabled ? "Disable" : "Enable"}
                </button>
                {e.enabled &&
                  now > Date.parse(e.start) &&
                  now < Date.parse(e.end) && (
                    <button
                      className="btn danger"
                      onClick={() =>
                        confirm("End this event now?") &&
                        store({ ...e, end: new Date(now).toISOString() })
                      }
                    >
                      End now
                    </button>
                  )}
              </div>
            </article>
          ))}
        </fieldset>
      </div>
    </section>
  );
}

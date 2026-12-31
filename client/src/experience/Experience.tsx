import { ReactNode, useCallback, useEffect, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { apiUrl } from "../api";
import { useAuth } from "../auth";
import "./season.css";
import { Midnight } from "./Midnight";

export const launch = Date.parse("2026-12-31T18:30:00.000Z");
export type Occasion = {
  id: string;
  name: string;
  start: string;
  end: string;
  priority: number;
  theme: "newyear" | "pongal";
  enabled: boolean;
  decorations: boolean;
  intensity: "low" | "medium" | "high";
  announcement: string;
  routes: string[];
  reduced: "off" | "static";
};
export function current(events: Occasion[], time: number, path: string) {
  return events
    .filter(
      (e) =>
        e.enabled &&
        Date.parse(e.start) <= time &&
        time < Date.parse(e.end) &&
        e.routes.some(
          (r) => r === "*" || path === r || path.startsWith(r + "/"),
        ),
    )
    .sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id))[0];
}

function Ornament({ event }: { event: Occasion }) {
  const size = { low: 8, medium: 14, high: 20 }[event.intensity];
  return (
    <svg aria-hidden viewBox="0 0 100 120" className="ornament">
      {event.theme === "newyear" ? (
        Array.from({ length: size }, (_, i) => (
          <g key={i} transform={"rotate(" + (360 * i) / size + " 50 50)"}>
            <path
              className="spark"
              d="M50 49V3"
              stroke={i % 3 ? "#e8bd50" : "#fff"}
              strokeWidth={i % 2 ? 1 : 2}
              strokeDasharray="8 5"
            />
          </g>
        ))
      ) : (
        <>
          <path d="M50 4L82 32 50 68 18 32Z" fill="#d96c24" stroke="#ffd975" />
          <path
            d="M50 4V68Q26 86 54 105M18 32Q50 16 82 32"
            fill="none"
            stroke="#fff2a1"
          />
          {Array.from({ length: size }, (_, i) => (
            <ellipse
              key={i}
              cx="50"
              cy="81"
              rx="4"
              ry="14"
              stroke="#eec457"
              fill="none"
              transform={"rotate(" + (360 * i) / size + " 50 95)"}
            />
          ))}
        </>
      )}
    </svg>
  );
}
export function Celebrations({
  event,
  preview = false,
}: {
  event: Occasion;
  preview?: boolean;
}) {
  return (
    <div
      className={
        "season " +
        event.theme +
        " " +
        (preview ? "sample " : "") +
        event.reduced
      }
    >
      {event.announcement && (
        <div className="greeting" role="status">
          {event.announcement}
        </div>
      )}
      {event.decorations && (
        <div className="edges" aria-hidden>
          <Ornament event={event} />
          <Ornament event={event} />
        </div>
      )}
    </div>
  );
}

function Launch({
  remaining,
  offline,
}: {
  remaining: number | null;
  offline: boolean;
}) {
  const seconds = Math.max(0, Math.ceil((remaining ?? 0) / 1000));
  const values = [
    Math.floor(seconds / 86400),
    Math.floor(seconds / 3600) % 24,
    Math.floor(seconds / 60) % 60,
    seconds % 60,
  ];
  return (
    <main className="launch">
      <div className="orbits" aria-hidden>
        {[0, 1, 2, 3].map((i) => (
          <i key={i} />
        ))}
      </div>
      <div className="invitation">
        <img
          src="/yds.png"
          alt="Yasin Digital Solutions"
          width="110"
          height="110"
        />
        <small>YASIN DIGITAL SOLUTIONS &nbsp; / &nbsp; 2027</small>
        <h1>
          Something Extraordinary
          <br />
          <em>Is About to Launch.</em>
        </h1>
        <p>Yasin Digital Solutions is preparing a new digital experience.</p>
        <div className="clock" role="timer" aria-live="off">
          {["Days", "Hours", "Minutes", "Seconds"].map((unit, i) => (
            <div key={unit}>
              <b key={values[i]}>
                {remaining === null ? "—" : String(values[i]).padStart(2, "0")}
              </b>
              <span>{unit}</span>
            </div>
          ))}
        </div>
        <p role="status">
          {offline
            ? "Reconnecting to server time…"
            : remaining === null
              ? "Synchronising with YDS…"
              : "Launching January 1, 2027 · 00:00 IST"}
        </p>
      </div>
    </main>
  );
}

type Sync = { now: number; events: Occasion[] | null };
export function ExperienceProvider({ children }: { children: ReactNode }) {
  const { me } = useAuth();
  const path = useLocation().pathname.toLowerCase().replace(/\/+$/, "") || "/";
  const operational =
    /^\/(login|register|admin|portal|apply|ai-workforce|verify|academy\/(dashboard|verify))(\/|$)/.test(
      path,
    ) ||
    (!!me && path.startsWith("/academy/"));
  const [time, setTime] = useState<number | null>(null);
  const navigate = useNavigate();
  const publicVisitor = !operational && me?.role !== "ADMIN";
  const [awaitingLaunch, setAwaitingLaunch] = useState(false);
  // Arm only after a confirmed pre-launch timestamp on a gated route.
  // A cold visit after midnight must preserve the requested URL.
  useEffect(() => {
    if (!publicVisitor) setAwaitingLaunch(false);
    else if (time !== null && time < launch) setAwaitingLaunch(true);
  }, [publicVisitor, time]);
  const finish = useCallback(() => {
    setAwaitingLaunch(false);
    navigate("/", { replace: true });
  }, [navigate]);
  const [events, setEvents] = useState<Occasion[]>([]);
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    let anchor: number | undefined,
      stamp = 0,
      live = true,
      request: AbortController | undefined;
    let refresh: number, tick: number;
    function update() {
      clearTimeout(tick);
      if (!live || document.hidden || anchor === undefined) return;
      const now = anchor + performance.now() - stamp;
      setTime(now);
      const next = [
        launch,
        ...eventsRef.flatMap((e) => [Date.parse(e.start), Date.parse(e.end)]),
      ].filter((v) => v > now);
      const delay = Math.min(
        now < launch ? 1000 - ((((now - launch) % 1000) + 1000) % 1000) : 60000,
        ...next.map((v) => v - now),
      );
      tick = window.setTimeout(update, Math.max(1, Math.ceil(delay)));
    }
    let eventsRef: Occasion[] = [];
    async function sync() {
      clearTimeout(refresh);
      request?.abort();
      const ctrl = (request = new AbortController());
      const timeout = setTimeout(() => ctrl.abort(), 8000);
      try {
        const response = await fetch(apiUrl("/experience"), {
          cache: "no-store",
          signal: ctrl.signal,
        });
        if (!response.ok) throw Error();
        const data: Sync = await response.json();
        if (
          !Number.isFinite(data.now) ||
          (data.events !== null && !Array.isArray(data.events))
        )
          throw Error();
        if (!live || ctrl !== request) return;
        anchor = data.now;
        stamp = performance.now();
        if (data.events) {
          eventsRef = data.events;
          setEvents(data.events);
        }
        setOffline(false);
        update();
      } catch {
        if (live && ctrl === request) setOffline(true);
      } finally {
        clearTimeout(timeout);
        if (live && ctrl === request && !document.hidden)
          refresh = window.setTimeout(
            sync,
            anchor === undefined ? 12000 : 60000,
          );
      }
    }
    function resume() {
      if (!document.hidden) {
        update();
        void sync();
      } else {
        clearTimeout(refresh);
        clearTimeout(tick);
      }
    }
    void sync();
    window.addEventListener("online", resume);
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("yds-schedule", resume);
    return () => {
      live = false;
      clearTimeout(refresh);
      clearTimeout(tick);
      request?.abort();
      window.removeEventListener("online", resume);
      window.removeEventListener("yds-schedule", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, []);
  if (publicVisitor && (time === null || time < launch))
    return (
      <Launch
        remaining={time === null ? null : launch - time}
        offline={offline}
      />
    );
  if (publicVisitor && awaitingLaunch) return <Midnight finish={finish} />;
  const event =
    !operational && time !== null ? current(events, time, path) : undefined;
  return (
    <>
      {event && <Celebrations key={event.id} event={event} />}
      {children}
    </>
  );
}

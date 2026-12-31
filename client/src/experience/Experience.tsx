import { ReactNode, useCallback, useEffect, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { apiUrl } from "../api";
import { motion } from "motion/react";
import { useQuiet } from "../Motion";
import "./season.css";
import { Midnight } from "./Midnight";

declare const __YDS_PREVIEW_ORIGIN__: string | null;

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

function Sky() {
  return (
    <div className="sky" aria-hidden="true">
      <svg viewBox="0 0 1200 800" preserveAspectRatio="xMidYMid slice">
        {[0, 1].map((side) => (
          <g
            key={side}
            transform={side ? "translate(1200 800) rotate(180)" : undefined}
          >
            <path
              d="M0 35L164 124 77 282 0 227M164 124L303 0M77 282L185 422 30 540 77 282 0 390M185 422L0 730M30 540L200 800M0 35L77 282"
              fill="none"
              stroke="#ce9e45"
              strokeWidth=".8"
              opacity=".38"
            />
            {[
              [164, 124],
              [77, 282],
              [185, 422],
              [30, 540],
            ].map(([x, y]) => (
              <circle key={x} cx={x} cy={y} r="3" fill="#edcf87" />
            ))}
          </g>
        ))}
      </svg>
      {Array.from({ length: 54 }, (_, i) => (
        <i
          key={i}
          style={{
            left: ((i * 37) % 101) + "%",
            top: ((i * i * 17) % 103) + "%",
            animationDelay: -i * 0.87 + "s",
            animationDuration: 9 + (i % 11) + "s",
          }}
        />
      ))}
      <span />
      <span />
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
  const quiet = useQuiet();
  const seconds = Math.max(0, Math.ceil((remaining ?? 0) / 1000));
  const values = [
    Math.floor(seconds / 86400),
    Math.floor(seconds / 3600) % 24,
    Math.floor(seconds / 60) % 60,
    seconds % 60,
  ];
  return (
    <main className="launch">
      <Sky />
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
              <motion.b
                key={remaining === null ? "sync" : values[i]}
                initial={quiet ? false : { opacity: 0.4, y: 10, rotateX: -34 }}
                animate={{ opacity: 1, y: 0, rotateX: 0 }}
                transition={{ duration: 0.35, ease: "easeOut" }}
              >
                {remaining === null ? "—" : String(values[i]).padStart(2, "0")}
              </motion.b>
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
  const path = useLocation().pathname.toLowerCase().replace(/\/+$/, "") || "/";
  const operational =
    /^\/(login|register|admin|portal|apply|ai-workforce|verify|academy\/(dashboard|verify))(\/|$)/.test(
      path,
    );
  const [time, setTime] = useState<number | null>(null);
  const navigate = useNavigate();
  const gateApplies =
    !operational && window.location.origin !== __YDS_PREVIEW_ORIGIN__;
  const [awaitingLaunch, setAwaitingLaunch] = useState(false);
  // Arm only after a confirmed pre-launch timestamp on a gated route.
  // A cold visit after midnight must preserve the requested URL.
  useEffect(() => {
    if (!gateApplies) setAwaitingLaunch(false);
    else if (time !== null && time < launch) setAwaitingLaunch(true);
  }, [gateApplies, time]);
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
    let retry = 12000;
    function update() {
      clearTimeout(tick);
      if (!live || document.hidden || anchor === undefined) return;
      const now = anchor + Math.floor(performance.now() - stamp);
      // Elapsed time interpolates digits only. A new server sample must authorize launch.
      if (anchor < launch && now >= launch) {
        setTime(null);
        void sync();
        return;
      }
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
      clearTimeout(tick);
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
          !Number.isSafeInteger(data.now) ||
          data.now <= 0 ||
          (data.events !== null && !Array.isArray(data.events))
        )
          throw Error();
        if (!live || ctrl !== request) return;
        if (anchor === undefined && data.now === launch)
          setAwaitingLaunch(true);
        anchor = data.now;
        retry = 60000;
        stamp = performance.now();
        if (data.events) {
          eventsRef = data.events;
          setEvents(data.events);
        }
        setOffline(false);
        update();
      } catch {
        if (live && ctrl === request) {
          setOffline(true);
          retry = 4000;
          if (anchor === undefined || anchor < launch) setTime(null);
          else update();
        }
      } finally {
        clearTimeout(timeout);
        if (live && ctrl === request && !document.hidden)
          refresh = window.setTimeout(sync, retry);
      }
    }
    function resume() {
      if (!document.hidden) {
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
  if (gateApplies && (time === null || time < launch))
    return (
      <Launch
        remaining={time === null ? null : launch - time}
        offline={offline}
      />
    );
  if (gateApplies && awaitingLaunch) return <Midnight finish={finish} />;
  const event =
    !operational && time !== null ? current(events, time, path) : undefined;
  return (
    <>
      {event && <Celebrations key={event.id} event={event} />}
      {children}
    </>
  );
}

import { motion } from "motion/react";
import {
  Globe,
  Code2,
  Brain,
  Smartphone,
  Megaphone,
  Workflow,
  Cloud,
  Headphones,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useQuiet } from "../Motion";
import "./midnight.css";

const services = [
  ["Website Development", Globe],
  ["Software Development", Code2],
  ["AI & Machine Learning", Brain],
  ["Android App Development", Smartphone],
  ["Digital Marketing", Megaphone],
  ["Business Automation", Workflow],
  ["Cloud & Hosting", Cloud],
  ["IT Support & Maintenance", Headphones],
] as const;
const bursts = [
  // Horizontal and vertical centre, ignition in seconds
  [0.23, 0.36, 0],
  [0.77, 0.29, 0.2],
  [0.51, 0.22, 0.49],
  [0.09, 0.73, 1],
  [0.93, 0.69, 1.2],
  [0.34, 0.09, 1.8],
  [0.72, 0.88, 2.15],
  [0.12, 0.2, 2.6],
  [0.86, 0.19, 2.85],
];

function Fireworks() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const compact = innerWidth < 640;
    const count = compact ? 42 : 96;
    function resize() {
      const ratio = Math.min(devicePixelRatio, compact ? 1 : 1.5);
      canvas.width = innerWidth * ratio;
      canvas.height = innerHeight * ratio;
    }
    resize();
    window.addEventListener("resize", resize);
    let frame = 0;
    const start = performance.now();
    function draw(now: number) {
      if (!ctx) return;
      const seconds = (now - start) / 1000;
      const { width: w, height: h } = canvas;
      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = "lighter";
      const radius = Math.min(w * 0.46, h * 0.41);
      for (const [x, y, delay] of bursts) {
        const t = seconds - delay;
        if (t < 0 || t > 1.7) continue;
        const cx = w * x,
          cy = h * y;
        const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
        glow.addColorStop(0, "#ffb62550");
        glow.addColorStop(1, "#a6650000");
        ctx.globalAlpha = Math.exp(-2 * t);
        ctx.fillStyle = glow;
        ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
        for (let i = 0; i < count; i++) {
          const angle = i * 2.39996;
          const speed = radius * (0.35 + (0.65 * ((i * 47) % 101)) / 100);
          const vx = Math.cos(angle) * speed,
            vy = Math.sin(angle) * speed;
          const d = 1 - Math.exp(-2.6 * t),
            tail = 1 - Math.exp(-2.6 * Math.max(0, t - 0.065));
          const fall = radius * 0.21 * t * t;
          ctx.globalAlpha = Math.pow(1 - t / 1.7, 1.35);
          ctx.strokeStyle = i % 4 ? "#ffc145" : "#fff4c2";
          ctx.lineWidth = compact ? 1 : 2;
          ctx.beginPath();
          ctx.moveTo(
            cx + vx * tail,
            cy + vy * tail + fall - radius * 0.025 * t,
          );
          ctx.lineTo(cx + vx * d, cy + vy * d + fall);
          ctx.stroke();
        }
      }
      if (seconds < 4.65) frame = requestAnimationFrame(draw);
    }
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
    };
  }, []);
  return <canvas ref={ref} aria-hidden="true" />;
}

export function Midnight({ finish }: { finish: () => void }) {
  const quiet = useQuiet();
  const [stage, setStage] = useState(0);
  useEffect(() => {
    const timers = quiet
      ? []
      : [850, 1850, 4600, 8950].map((delay, i) =>
          window.setTimeout(() => setStage(i + 1), delay),
        );
    timers.push(window.setTimeout(finish, quiet ? 5500 : 9400));
    return () => timers.forEach(clearTimeout);
  }, [quiet, finish]);
  return (
    <main
      className={"midnight" + (!quiet && stage === 4 ? " departing" : "")}
      aria-label="YDS New Year celebration"
    >
      {!quiet && stage < 3 && <Fireworks />}
      <div className="midnight-copy" aria-live="polite">
        {(quiet || stage >= 1) && (
          <motion.div
            layout={quiet ? false : "position"}
            transition={{ duration: 0.55 }}
          >
            <img
              className="midnight-logo"
              src="/yds.png"
              width="154"
              height="154"
              alt="Yasin Digital Solutions"
            />
          </motion.div>
        )}
        {(quiet || stage === 2) && (
          <div className="midnight-welcome">
            <h1>
              HAPPY NEW YEAR <span>2027</span>
            </h1>
            <p>Welcome to a New Era of Digital Innovation.</p>
          </div>
        )}
        {(quiet || stage >= 3) && (
          <section className="midnight-services">
            <h2>YDS Services</h2>
            <ul>
              {services.map(([name, Icon], index) => (
                <li key={name} style={{ animationDelay: index * 0.095 + "s" }}>
                  <Icon aria-hidden size={25} strokeWidth={1.45} />
                  {name}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      {!quiet && (
        <button type="button" onClick={finish}>
          Skip celebration →
        </button>
      )}
    </main>
  );
}

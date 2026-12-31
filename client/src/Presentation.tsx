import { ReactNode, useRef } from "react";
import { Link } from "react-router-dom";
import { motion, useInView } from "motion/react";
import {
  ArrowUpRight,
  Code2,
  Globe,
  Smartphone,
  Brain,
  Cloud,
} from "lucide-react";
import { useGSAP } from "@gsap/react";
import { gsap } from "gsap";
import { Reveal, useQuiet } from "./Motion";
import { rhythm } from "./rhythm";
import "./presentation.css";

const symbols: Record<string, typeof Code2> = {
  "software-development": Code2,
  "web-development": Globe,
  "mobile-app-development": Smartphone,
  "ai-ml-solutions": Brain,
  "cloud-digital-solutions": Cloud,
};
type Service = { slug: string; title: string; summary: string };
export function ServiceCard({
  service,
  index,
}: {
  service: Service;
  index: number;
}) {
  const quiet = useQuiet();
  const Icon = symbols[service.slug] || Code2;
  return (
    <Reveal index={index}>
      <Link
        className="card capability"
        to={"/services/" + service.slug}
        onPointerMove={(event) => {
          if (quiet || event.pointerType !== "mouse") return;
          const el = event.currentTarget,
            b = el.getBoundingClientRect();
          const x = (event.clientX - b.left) / b.width,
            y = (event.clientY - b.top) / b.height;
          el.style.setProperty("--rx", (0.5 - y) * rhythm.tilt + "deg");
          el.style.setProperty("--ry", (x - 0.5) * rhythm.tilt + "deg");
          el.style.setProperty("--shine", x * 100 + "%");
        }}
      >
        <div className="symbol">
          <Icon aria-hidden />
          <small>{String(index + 1).padStart(2, "0")}</small>
        </div>
        <h3>{service.title}</h3>
        <p className="muted">{service.summary}</p>
        <ArrowUpRight className="exit" aria-hidden />
      </Link>
    </Reveal>
  );
}

export function Story({ children }: { children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null),
    quiet = useQuiet();
  useGSAP(
    () => {
      if (quiet || !root.current) return;
      const entries = root.current.querySelectorAll(
        "h2,.timeline .t,.story-copy",
      );
      entries.forEach((entry) =>
        gsap.from(entry, {
          y: rhythm.lift,
          opacity: 0.55,
          duration: rhythm.reveal,
          ease: "power3.out",
          scrollTrigger: { trigger: entry, start: "top 92%", once: true },
        }),
      );
      const timeline = root.current.querySelector(".timeline");
      if (timeline)
        gsap.fromTo(
          timeline,
          { "--read": 0 },
          {
            "--read": 1,
            ease: "none",
            scrollTrigger: {
              trigger: timeline,
              start: "top 88%",
              end: "bottom 78%",
              scrub: 0.35,
            },
          },
        );
    },
    { scope: root, dependencies: [quiet], revertOnUpdate: true },
  );
  return (
    <div className="story" ref={root}>
      {children}
    </div>
  );
}

export function Meter({
  label,
  value,
  max,
}: {
  label: string;
  value: number;
  max: number;
}) {
  const ref = useRef<HTMLDivElement>(null),
    visible = useInView(ref, { once: true }),
    quiet = useQuiet();
  if (!(max > 0)) return null;
  const fraction = Math.min(1, Math.max(0, value / max));
  return (
    <div
      className="meter"
      ref={ref}
      role="progressbar"
      aria-label={label}
      aria-valuenow={value}
      aria-valuemax={max}
    >
      <motion.div
        initial={false}
        animate={{ scaleX: quiet || visible ? fraction : 0 }}
        transition={{ duration: quiet ? 0 : rhythm.reveal, ease: rhythm.ease }}
      />
    </div>
  );
}

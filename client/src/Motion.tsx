import { rhythm } from "./rhythm";
import {
  useRef,
  useSyncExternalStore,
  useState,
  useEffect,
  ReactNode,
  Component,
  lazy,
  Suspense,
} from "react";
import {
  motion,
  useScroll,
  useTransform,
  useSpring,
  useInView,
  animate as tween,
} from "motion/react";
import { Link } from "react-router-dom";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import { createScope, animate, stagger } from "animejs";
import "animate.css/source/_vars.css";
import "animate.css/source/_base.css";
import "animate.css/source/fading_entrances/fadeInUp.css";
import "./motion.css";
gsap.registerPlugin(useGSAP, ScrollTrigger);
export const spring = {
  type: "spring",
  stiffness: 380,
  damping: 30,
  mass: 0.8,
} as const;
const preference = matchMedia("(prefers-reduced-motion: reduce)");
if (import.meta.env.DEV && import.meta.env.VITE_MOTION_DIAGNOSTICS === "1") {
  console.debug("[yds-motion] initialized", {
    gsap: gsap.version,
    registeredScrollTrigger: ScrollTrigger.version,
    activeTriggers: ScrollTrigger.getAll().length,
    reduced: preference.matches,
  });
}
const subscribers = new Set<() => void>();
function broadcast() {
  if (import.meta.env.DEV && import.meta.env.VITE_MOTION_DIAGNOSTICS === "1")
    console.debug("[yds-motion] reduced", preference.matches);
  subscribers.forEach((listener) => listener());
}
function subscribe(listener: () => void) {
  if (!subscribers.size) preference.addEventListener("change", broadcast);
  subscribers.add(listener);
  return () => {
    subscribers.delete(listener);
    if (!subscribers.size) preference.removeEventListener("change", broadcast);
  };
}
export function useQuiet() {
  return useSyncExternalStore(subscribe, () => preference.matches);
}
export function Words({ text }: { text: string }) {
  return (
    <>
      {text.split(" ").map((word, i) => (
        <span key={i}>
          {i > 0 ? " " : ""}
          <span className="word-frame">
            <span className="word">{word}</span>
          </span>
        </span>
      ))}
    </>
  );
}
export function BackToTop() {
  const quiet = useQuiet();
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const check = () => setVisible(scrollY > innerHeight);
    check();
    window.addEventListener("scroll", check, { passive: true });
    return () => window.removeEventListener("scroll", check);
  }, []);
  return visible ? (
    <button
      className="to-top"
      aria-label="Back to top"
      onClick={() => {
        document
          .querySelector<HTMLElement>("#content")
          ?.focus({ preventScroll: true });
        window.scrollTo({ top: 0, behavior: quiet ? "instant" : "smooth" });
      }}
    >
      ↑
    </button>
  ) : null;
}
type Children = { children: ReactNode };
export function Progress() {
  const { scrollYProgress } = useScroll();
  return <motion.div className="reading" style={{ scaleX: scrollYProgress }} />;
}
export function Hero({ children }: Children) {
  const root = useRef<HTMLElement>(null),
    quiet = useQuiet();
  useGSAP(
    () => {
      if (quiet) return;
      gsap
        .timeline({ defaults: { ease: "power3.out" } })
        .from(".line .word", {
          yPercent: 96,
          opacity: 0.32,
          stagger: rhythm.stagger,
          duration: rhythm.headline,
        })
        .from(
          "p,.row",
          { opacity: 0.35, y: 16, stagger: 0.09, duration: 0.55 },
          0.2,
        );
      gsap.to(".stage", {
        yPercent: 12,
        opacity: 0.35,
        scrollTrigger: {
          trigger: root.current,
          start: "top top",
          end: "bottom 20%",
          scrub: 0.4,
          invalidateOnRefresh: true,
        },
      });
    },
    { scope: root, dependencies: [quiet], revertOnUpdate: true },
  );
  return (
    <section ref={root} className="hero">
      {children}
    </section>
  );
}
export function Reveal({ children, index = 0 }: { index?: number } & Children) {
  const quiet = useQuiet();
  return (
    <motion.div
      initial={quiet ? false : { opacity: 0.6, y: rhythm.lift }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: rhythm.threshold }}
      transition={{
        duration: quiet ? 0 : rhythm.reveal,
        ease: rhythm.ease,
        delay: quiet ? 0 : Math.min(index, 5) * rhythm.stagger,
      }}
    >
      {children}
    </motion.div>
  );
}
export function Magnetic({ to, children }: { to: string } & Children) {
  const x = useSpring(0, spring),
    y = useSpring(0, spring),
    quiet = useQuiet();
  return (
    <motion.span
      style={{ x, y, display: "inline-flex" }}
      whileTap={quiet ? undefined : { scale: 0.96 }}
      onPointerMove={(e) => {
        if (quiet || e.pointerType !== "mouse") return;
        const b = e.currentTarget.getBoundingClientRect();
        x.set((e.clientX - b.left - b.width / 2) * rhythm.magnetic);
        y.set((e.clientY - b.top - b.height / 2) * rhythm.magnetic);
      }}
      onPointerLeave={() => {
        x.set(0);
        y.set(0);
      }}
    >
      <Link className="btn primary" to={to}>
        {children}
      </Link>
    </motion.span>
  );
}
export function Spotlight({ children }: Children) {
  const quiet = useQuiet();
  return (
    <article
      className="spot"
      onPointerMove={(e) => {
        if (quiet || e.pointerType !== "mouse") return;
        const el = e.currentTarget,
          b = el.getBoundingClientRect();
        el.style.setProperty(
          "--point",
          e.clientX - b.left + "px " + (e.clientY - b.top) + "px",
        );
      }}
    >
      {children}
    </article>
  );
}
export function Photo({ src, alt }: { src: string; alt: string }) {
  const ref = useRef<HTMLDivElement>(null),
    quiet = useQuiet();
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start end", "end start"],
  });
  const y = useTransform(
    scrollYProgress,
    [0, 1],
    [-rhythm.parallax + "%", rhythm.parallax + "%"],
  );
  return (
    <motion.div
      ref={ref}
      className="project-window"
      initial={quiet ? false : { clipPath: "inset(0 100% 0 0)" }}
      whileInView={{ clipPath: "inset(0 0% 0 0)" }}
      viewport={{ once: true }}
      transition={{ duration: quiet ? 0 : 0.75, ease: rhythm.ease }}
    >
      <motion.img
        src={src}
        alt={alt}
        loading="lazy"
        style={quiet ? {} : { y }}
      />
    </motion.div>
  );
}
export function Counter({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null),
    active = useInView(ref, { once: true }),
    quiet = useQuiet();
  useEffect(() => {
    if (!active || quiet || !Number.isFinite(value)) return;
    const control = tween(0, value, {
      duration: 0.75,
      onUpdate: (n) => {
        if (ref.current) ref.current.textContent = String(Math.round(n));
      },
    });
    return () => {
      control.stop();
      if (ref.current) ref.current.textContent = String(value);
    };
  }, [active, quiet, value]);
  return (
    <span aria-label={String(value)}>
      <span aria-hidden ref={ref}>
        {value}
      </span>
    </span>
  );
}
export function Diagram({ children }: Children) {
  const root = useRef<HTMLDivElement>(null),
    active = useInView(root, { once: true }),
    quiet = useQuiet();
  useEffect(() => {
    if (!active || quiet || !root.current) return;
    const scope = createScope({ root: root.current }).add(() => {
      animate("g", {
        opacity: [0.2, 1],
        delay: stagger(160),
        duration: 800,
      });
      animate("path", { strokeDashoffset: [90, 0], duration: 1400 });
    });
    return () => scope.revert();
  }, [active, quiet]);
  return (
    <div ref={root} className="diagram">
      {children}
    </div>
  );
}
export function Sequence({ children }: Children) {
  const ref = useRef<HTMLDivElement>(null),
    quiet = useQuiet();
  useGSAP(
    () => {
      if (quiet) return;
      gsap
        .timeline({
          scrollTrigger: {
            trigger: ref.current,
            start: "top 94%",
            end: "center 60%",
            scrub: 0.4,
          },
        })
        .from("path", { strokeDashoffset: 100, ease: "none", duration: 1 })
        .from("li", { y: 18, opacity: 0.4, stagger: 0.2, duration: 0.4 }, 0);
    },
    { scope: ref, dependencies: [quiet], revertOnUpdate: true },
  );
  return (
    <div ref={ref}>
      <svg
        width="100%"
        height="6"
        preserveAspectRatio="none"
        viewBox="0 0 100 6"
        aria-hidden
      >
        <path d="M0 3H100" stroke="var(--brand)" strokeDasharray="100" />
      </svg>
      {children}
    </div>
  );
}
export function Review({ children }: Children) {
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button className="btn" onClick={() => ref.current?.showModal()}>
        Review submission
      </button>
      <dialog ref={ref} aria-label="Review submission">
        <button className="btn" onClick={() => ref.current?.close()}>
          Close
        </button>
        {children}
      </dialog>
    </>
  );
}
const Network = lazy(() => import("./Network"));
class Boundary extends Component<Children & { fallback: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
export function Stage({ children }: Children) {
  const quiet = useQuiet();
  const [enabled, set] = useState(false);
  useEffect(() => {
    const q = matchMedia("(min-width: 760px)");
    if (import.meta.env.DEV && import.meta.env.VITE_MOTION_DIAGNOSTICS === "1")
      console.debug("[yds-motion] stage mount", { quiet, wide: q.matches });
    function check() {
      if (quiet || !q.matches) return set(false);
      const gl = document.createElement("canvas").getContext("webgl2");
      set(!!gl);
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
    }
    check();
    q.addEventListener("change", check);
    return () => {
      q.removeEventListener("change", check);
      if (import.meta.env.DEV && import.meta.env.VITE_MOTION_DIAGNOSTICS === "1")
        console.debug("[yds-motion] stage cleanup");
    };
  }, [quiet]);
  return (
    <div className="stage">
      <span className="axis" aria-hidden="true">
        01 / SYSTEM ARCHITECTURE
      </span>
      {!enabled || quiet ? (
        children
      ) : (
        <Boundary fallback={children}>
          <Suspense fallback={children}>
            <Network />
          </Suspense>
        </Boundary>
      )}
    </div>
  );
}

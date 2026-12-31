import { rhythm } from "./rhythm";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import { Group, BufferAttribute } from "three";
const nodes = Array.from(
  { length: 8 },
  (_, i) =>
    [
      Math.cos((i * Math.PI) / 4) * 2.45,
      ((i % 3) - 1) * 0.55,
      Math.sin((i * Math.PI) / 4) * 2.45,
    ] as const,
);
const wires = new Float32Array(
  nodes.flatMap(([x, y, z], i) => [
    0,
    0,
    0,
    x * 0.65,
    0,
    z * 0.65,
    x * 0.65,
    0,
    z * 0.65,
    x,
    y,
    z,
    x,
    y,
    z,
    ...nodes[(i + 1) % 8],
  ]),
);
const dust = Float32Array.from(
  { length: 3 * 130 },
  (_, i) => Math.sin(i * 41.73 + Math.cos(i * 13.12)) * 3.3,
);
function Assembly() {
  const signals = useRef<BufferAttribute>(null!);
  const particles = useRef<Group>(null!);
  const root = useRef<Group>(null!),
    core = useRef<Group>(null!),
    time = useRef(0);
  const { invalidate, gl } = useThree();
  useEffect(() => {
    let visible = false,
      tick: number | undefined;
    const schedule = () => {
      window.clearInterval(tick);
      if (visible && !document.hidden)
        tick = window.setInterval(invalidate, 1000 / 30);
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      schedule();
    });
    observer.observe(gl.domElement);
    if (import.meta.env.DEV && import.meta.env.VITE_MOTION_DIAGNOSTICS === "1")
      console.debug("[yds-motion] Three.js scene initialized");
    document.addEventListener("visibilitychange", schedule);
    return () => {
      if (import.meta.env.DEV && import.meta.env.VITE_MOTION_DIAGNOSTICS === "1")
        console.debug("[yds-motion] Three.js scene cleanup");
      observer.disconnect();
      document.removeEventListener("visibilitychange", schedule);
      window.clearInterval(tick);
    };
  }, [invalidate, gl]);
  useFrame(({ pointer, camera }, delta) => {
    const t = (time.current += Math.min(delta, 0.06));
    root.current.rotation.y = t * 0.12 + pointer.x * rhythm.pointer;
    core.current.position.y = Math.sin(t * 1.6) * 0.12;
    camera.position.y += (4 + pointer.y * 0.55 - camera.position.y) * 0.06;
    particles.current.rotation.y = -t * 0.045;
    nodes.forEach(([x, y, z], i) => {
      const u = (t * 0.36 + i * 0.19) % 1;
      signals.current.setXYZ(
        i,
        x * u,
        y * Math.max(0, (u - 0.65) / 0.35),
        z * u,
      );
    });
    signals.current.needsUpdate = true;
    camera.lookAt(0, 0, 0);
  });
  return (
    <group ref={root}>
      <group ref={particles}>
        <points>
          <bufferGeometry>
            <bufferAttribute attach="attributes-position" args={[dust, 3]} />
          </bufferGeometry>
          <pointsMaterial
            size={0.018}
            color="#ffdd85"
            transparent
            opacity={0.64}
            depthWrite={false}
          />
        </points>
      </group>
      <points frustumCulled={false}>
        <bufferGeometry>
          <bufferAttribute
            ref={signals}
            attach="attributes-position"
            args={[new Float32Array(nodes.length * 3), 3]}
          />
        </bufferGeometry>
        <pointsMaterial color="#fff4cb" size={0.085} />
      </points>
      <lineSegments>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[wires, 3]} />
        </bufferGeometry>
        <lineBasicMaterial color="#e6bf66" />
      </lineSegments>
      {nodes.map((p, i) => (
        <mesh key={i} position={[...p]}>
          <octahedronGeometry args={[0.14]} />
          <meshStandardMaterial
            color="#ffcd67"
            emissive="#966820"
            metalness={0.65}
            roughness={0.24}
          />
        </mesh>
      ))}
      <group ref={core}>
        {[-1, 0, 1].map((i) => (
          <group key={i} position-y={i * 0.54}>
            <mesh>
              <boxGeometry args={[1.85, 0.27, 1.85]} />
              <meshStandardMaterial
                color="#393632"
                metalness={0.74}
                roughness={0.3}
              />
            </mesh>
            <mesh position-y={0.15}>
              <boxGeometry args={[1.84, 0.035, 1.84]} />
              <meshStandardMaterial color="#ebb854" emissive="#684212" />
            </mesh>
            <mesh position-y={0.19} rotation-x={-Math.PI / 2}>
              <planeGeometry args={[1.75, 1.75, 6, 6]} />
              <meshBasicMaterial wireframe color="#72552a" />
            </mesh>
          </group>
        ))}
      </group>
      {[2.86, 3.03].map((r) => (
        <mesh key={r} rotation-x={-Math.PI / 2}>
          <ringGeometry args={[r, r + 0.012, 96]} />
          <meshBasicMaterial color="#98763c" />
        </mesh>
      ))}
    </group>
  );
}
export default function Network() {
  return (
    <Canvas
      aria-label="Layered application servers and connected nodes"
      frameloop="demand"
      dpr={[1, 1.35]}
      camera={{ position: [4, 4, 6], fov: 43 }}
    >
      <ambientLight intensity={1.8} />
      <directionalLight position={[4, 6, 2]} intensity={4} />
      <pointLight position={[-3, 2, 1]} color="#ffcb76" intensity={38} />
      <Assembly />
    </Canvas>
  );
}

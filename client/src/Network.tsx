import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import { Group } from "three";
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
function Assembly() {
  const root = useRef<Group>(null!),
    core = useRef<Group>(null!),
    time = useRef(0);
  const { invalidate, gl } = useThree();
  useEffect(() => {
    let visible = false;
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
    });
    observer.observe(gl.domElement);
    const tick = setInterval(() => {
      if (visible && !document.hidden) invalidate();
    }, 1000 / 30);
    return () => {
      observer.disconnect();
      clearInterval(tick);
    };
  }, [invalidate, gl]);
  useFrame(({ pointer, camera }, delta) => {
    const t = (time.current += Math.min(delta, 0.06));
    root.current.rotation.y = t * 0.12 + pointer.x * 0.16;
    core.current.position.y = Math.sin(t * 1.6) * 0.12;
    camera.position.y += (4 + pointer.y * 0.55 - camera.position.y) * 0.06;
    camera.lookAt(0, 0, 0);
  });
  return (
    <group ref={root}>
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
              <planeGeometry args={[1.75, 1.75, 8, 8]} />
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
      camera={{ position: [4, 4, 6], fov: 46 }}
    >
      <ambientLight intensity={1.8} />
      <directionalLight position={[4, 6, 2]} intensity={4} />
      <pointLight position={[-3, 2, 1]} color="#ffcb76" intensity={38} />
      <Assembly />
    </Canvas>
  );
}

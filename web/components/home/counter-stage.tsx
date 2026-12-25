"use client";
import { Environment, Lightformer, PerformanceMonitor } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { type RefObject, Suspense, useRef, useState } from "react";
import { type Group, MathUtils } from "three";
import { Scan, type ScanName } from "./scan";

/** [scan, x, y, z, size, turn] resting on the board or the counter */
const SET: [ScanName, number, number, number, number, number][] = [
  ["board", 0, 0, .35, 3.7, .12], ["lidded", -.62, .2, -.25, 1.5, .5], ["pan", 1.75, 0, -.75, 1.75, -.7], ["onion", .52, .2, .55, .62, .4], ["onion", 1.02, .2, .18, .52, 2.4],
  ["ginger", -.1, .2, .95, .7, 1.2], ["lime", .98, .2, .85, .38, .3], ["lime", 1.98, 0, .75, .4, 2], ["pomegranate", -1.95, 0, .72, .72, 1], ["lemon", -1.42, 0, 1.32, .44, .6],
];
export interface Turn { target: number; velocity: number }
function Counter({ turn, still }: { turn: RefObject<Turn>; still: boolean }) {
  const g = useRef<Group>(null);
  const small = useThree((s) => s.size.width < 1024);
  useFrame(({ pointer, camera }, d) => {
    const t = turn.current; t.target += t.velocity; t.velocity *= .94;
    if (g.current) g.current.rotation.y = MathUtils.damp(g.current.rotation.y, t.target + (still ? 0 : pointer.x * .12), 5, d);
    camera.position.y = MathUtils.damp(camera.position.y, 2.9 + (still ? 0 : pointer.y * .5), 3, d); camera.position.z = small ? 8.6 : 7.4; camera.lookAt(0, .5, 0);
  });
  return <group position={[small ? 0 : 1.5, 0, 0]} scale={small ? 1 : .84}><group ref={g}>{SET.map(([name, x, y, z, size, r], i) => <group key={i} position={[x, y, z]} rotation={[0, r, 0]} scale={size}><Scan name={name} rest shadows /></group>)}</group><mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -.004, 0]} receiveShadow><planeGeometry args={[14, 14]} /><shadowMaterial opacity={.55} /></mesh></group>;
}
export default function CounterStage({ turn, still, active }: { turn: RefObject<Turn>; still: boolean; active: boolean }) {
  const [dpr, setDpr] = useState<number | [number, number]>([1, 1.6]);
  return (
    <Canvas shadows="variance" camera={{ position: [0, 2.9, 6.3], fov: 32 }} dpr={dpr} frameloop={active ? "always" : "never"} gl={{ antialias: true, alpha: true }} aria-hidden>
      <PerformanceMonitor flipflops={1} onDecline={() => setDpr((d) => (Array.isArray(d) ? 1 : .7))} onFallback={() => setDpr(.7)} />
      <spotLight position={[-4, 6, 3.5]} angle={.5} penumbra={.9} intensity={130} color="#ffe6c2" castShadow shadow-mapSize={[1024, 1024]} shadow-bias={-.0004} shadow-radius={6} /><pointLight position={[4, 2, -2]} intensity={16} color="#ff7a35" />
      <Environment resolution={128} frames={1}><color attach="background" args={["#8a5a34"]} /><Lightformer form="rect" intensity={3.2} color="#fff0d6" position={[-4, 3, 4]} scale={[5, 4, 1]} /><Lightformer form="rect" intensity={1.5} color="#ff9b57" position={[5, 1.5, -1]} rotation={[0, -Math.PI / 2, 0]} scale={[4, 3, 1]} /><Lightformer form="ring" intensity={.6} color="#fff" position={[0, 5, 0]} rotation={[Math.PI / 2, 0, 0]} scale={3} /></Environment>
      <Suspense fallback={null}><Counter turn={turn} still={still} /></Suspense>
    </Canvas>
  );
}

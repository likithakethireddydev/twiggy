"use client";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Environment, Lightformer, useGLTF } from "@react-three/drei";
import { Suspense, useMemo, useRef } from "react";
import { HERO_DISHES, type HeroDish } from "@/lib/hero-dishes";
import { type Group, MathUtils, type Mesh } from "three";

const url = (id: string) => `/models/${id}.glb`;

function Dish({ dish, safe, index, still }: { dish: HeroDish; safe: boolean; index: number; still: boolean }) {
  const { scene } = useGLTF(url(dish.id), false, true);
  const model = useMemo(() => { const m = scene.clone(); m.traverse((o) => { const mat = (o as Mesh).material; if (mat && "envMapIntensity" in mat) mat.envMapIntensity = 1.05; }); return m; }, [scene]);
  const group = useRef<Group>(null), spin = useRef<Group>(null);
  const tall = useThree((s) => s.size.width < 768);
  const [x, y, z, size] = tall ? dish.tall : dish.wide;
  const invalidate = useThree((s) => s.invalidate);
  useFrame(({ clock, pointer }, delta) => {
    const g = group.current, s = spin.current;
    if (!g || !s) return;
    const t = still ? 0 : clock.elapsedTime, d = Math.min(delta, .05), depth = 1 + z * .35;
    // Unsafe dishes drop off the counter; safe ones drift and lean toward the pointer.
    g.position.x = MathUtils.damp(g.position.x, x + (still ? 0 : pointer.x * .14 * depth), 4, d);
    g.position.y = MathUtils.damp(g.position.y, safe ? y + Math.sin(t * .7 + index * 1.7) * .06 + (still ? 0 : pointer.y * .1 * depth) : -5.5, safe ? 3.2 : 2.2, d);
    g.position.z = z;
    g.rotation.x = MathUtils.damp(g.rotation.x, (safe ? dish.tilt : dish.tilt + 1.7) - (still ? 0 : pointer.y * .12), 3, d);
    g.rotation.z = MathUtils.damp(g.rotation.z, safe ? Math.sin(t * .5 + index) * .04 : .8 * (index % 2 ? 1 : -1), 3, d);
    s.rotation.y = index * .8 + t * .07 * (index % 2 ? 1 : -1);
    if (still && Math.abs(g.position.y - (safe ? y : -5.5)) > .01) invalidate();
  });
  return <group ref={group} position={[x, y - 1.2, z]} scale={size} rotation={[dish.tilt, 0, 0]}><group ref={spin}><primitive object={model} /></group></group>;
}

export default function HeroScene({ isSafe, still }: { isSafe: (d: HeroDish) => boolean; still: boolean }) {
  return (
    <Canvas camera={{ position: [0, 0, 9.5], fov: 28 }} dpr={[1, 1.75]} frameloop={still ? "demand" : "always"} gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }} aria-hidden>
      <ambientLight intensity={.35} color="#ffe2bf" />
      <directionalLight position={[-4, 6, 6]} intensity={2.1} color="#fff0d8" />
      <directionalLight position={[6, 1, 3]} intensity={.7} color="#ff9d4d" />
      <Environment resolution={128} frames={1}>
        <Lightformer form="rect" intensity={3.2} color="#fff3df" position={[-4, 5, 4]} scale={[5, 4, 1]} />
        <Lightformer form="rect" intensity={1.4} color="#ffb066" position={[6, 1, 2]} scale={[3, 5, 1]} />
        <Lightformer form="rect" intensity={.6} color="#ffe9cf" position={[0, -5, 3]} scale={[8, 3, 1]} rotation={[Math.PI / 2, 0, 0]} />
      </Environment>
      <Suspense fallback={null}>{HERO_DISHES.map((d, i) => <Dish key={d.id} dish={d} index={i} safe={isSafe(d)} still={still} />)}</Suspense>
    </Canvas>
  );
}
HERO_DISHES.forEach((d) => useGLTF.preload(url(d.id), false, true));

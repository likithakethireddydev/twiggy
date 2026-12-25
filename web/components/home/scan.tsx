"use client";
import { useGLTF } from "@react-three/drei";
import { useMemo } from "react";
import { Box3, type Mesh, type MeshStandardMaterial, Vector3 } from "three";

export const SCANS = { lime: "food-lime-01", lemon: "lemon", ginger: "food-ginger-01", pomegranate: "food-pomegranate-01", onion: "yellow-onion", lidded: "brass-pot-01", pan: "brass-pan-01", board: "wooden-cutting-board" } as const;
export type ScanName = keyof typeof SCANS;
const url = (n: ScanName) => `/models/${SCANS[n]}.glb`;

/** A photogrammetry scan from Poly Haven (CC0), scaled so its longest side is 1 and centred, or resting on the ground. */
export function Scan({ name, rest, shadows }: { name: ScanName; rest?: boolean; shadows?: boolean }) {
  const { scene } = useGLTF(url(name), false, true);
  const model = useMemo(() => {
    const m = scene.clone(); m.updateMatrixWorld(true);
    const box = new Box3().setFromObject(m), size = box.getSize(new Vector3()), centre = box.getCenter(new Vector3()), k = 1 / Math.max(size.x, size.y, size.z);
    m.scale.multiplyScalar(k); m.position.sub(centre.multiplyScalar(k)); if (rest) m.position.y += (size.y * k) / 2;
    m.traverse((o) => { const mesh = o as Mesh; if (mesh.isMesh) { mesh.castShadow = mesh.receiveShadow = !!shadows; (mesh.material as MeshStandardMaterial).envMapIntensity = 1.1; } });
    return m;
  }, [scene, rest, shadows]);
  return <primitive object={model} />;
}
export const preload = (...names: ScanName[]) => names.forEach((n) => useGLTF.preload(url(n), false, true));

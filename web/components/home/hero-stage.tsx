"use client";
import { Environment, Lightformer, PerformanceMonitor, useTexture } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { type RefObject, Suspense, useMemo, useRef, useState } from "react";
import { Color, type Group, LinearMipmapLinearFilter, MathUtils, type Mesh, NormalBlending, ShaderMaterial, SRGBColorSpace, Vector2, Vector3 } from "three";
import { SLIDES } from "@/lib/slides";
import { preload, Scan, type ScanName } from "./scan";

const SPACING = 7.4;
/** Loose ingredients, nearer the camera than the dishes, so they cross the frame faster. [slide, x, y, z, size, scan] */
const LOOSE: [number, number, number, number, number, ScanName][] = [
  [0, -1.05, 1.32, 1.5, .5, "lime"], [0, 2.45, 1.2, 1.6, .56, "onion"], [1, -.75, -1.02, 1.9, .5, "ginger"], [1, 2.55, 1.2, 1.3, .42, "lemon"],
  [2, 2.2, -.85, 2.2, .5, "lime"], [2, -1.25, 1.3, 1.2, .5, "onion"], [3, -.8, -1.02, 2.1, .62, "ginger"], [3, 2.5, 1.15, 1.4, .55, "onion"],
  [4, 2.3, -.85, 2, .5, "lemon"], [4, -1.15, 1.28, 1.4, .52, "onion"], [5, -.85, -.95, 2, .6, "pomegranate"], [5, 2.5, 1.2, 1.2, .42, "pomegranate"],
];

const VERT = `uniform sampler2D map; uniform float lift; varying vec2 vUv;
void main(){ vUv=uv; float d=textureLod(map,uv,5.).r; vec3 p=position; p.z+=(d-.35)*lift; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }`;
const FRAG = `uniform sampler2D photo, map; uniform vec3 ground; uniform vec2 light, px, feather; uniform float show; varying vec2 vUv;
void main(){
  vec4 m=texture2D(map,vUv); float d=m.r;
  vec3 dish=texture2D(photo,vUv).rgb, back=texture2D(photo,vUv,3.2).rgb;
  float gx=texture2D(map,vUv+vec2(px.x,0.)).r-texture2D(map,vUv-vec2(px.x,0.)).r, gy=texture2D(map,vUv+vec2(0.,px.y)).r-texture2D(map,vUv-vec2(0.,px.y)).r;
  vec3 n=normalize(vec3(-gx*5.,-gy*5.,1.)), l=normalize(vec3(light*1.5,.9));
  float lit=max(0.,dot(n,l)); dish*=.56+.5*lit;
  float pool=smoothstep(.95,.15,distance(vUv,vec2(.5)+light*.12)); dish*=.7+.36*pool;
  float grey=dot(back,vec3(.3,.59,.11)); back=mix(vec3(grey),back,.5)*ground*1.5+ground*.18;
  vec3 c=mix(back,dish,smoothstep(.4,.97,m.g));
  float a=smoothstep(0.,feather.x,vUv.x)*smoothstep(1.,1.-feather.y,vUv.x)*smoothstep(0.,.22,vUv.y)*smoothstep(1.,.8,vUv.y);
  gl_FragColor=vec4(c,a*show);
  #include <colorspace_fragment>
}`;
const STEAM = `uniform float t, k; varying vec2 vUv;
float h(vec2 p){ return fract(sin(dot(p,vec2(41.3,289.1)))*45758.5); }
float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
float f(vec2 p){ float v=0.,a=.5; for(int i=0;i<4;i++){ v+=a*n(p); p=p*2.1+3.; a*=.5; } return v; }
void main(){ vec2 u=vUv; float w=f(vec2(u.x*3.+f(vec2(u.y*2.,t*.12))*1.4,u.y*2.2-t*.22)); float s=smoothstep(.46,.86,w);
  s*=smoothstep(.0,.25,u.y)*smoothstep(1.,.45,u.y)*smoothstep(.0,.35,u.x)*smoothstep(1.,.65,u.x); gl_FragColor=vec4(vec3(1.,.95,.88),s*.5*k); }`;

const phone = (w: number) => w < 1024;

function Dish({ index, progress, light }: { index: number; progress: RefObject<number>; light: RefObject<Vector2> }) {
  const slide = SLIDES[index]!;
  const [photo, map] = useTexture([`/hero/${slide.slug}.webp`, `/hero/${slide.slug}-map.png`]) as [import("three").Texture, import("three").Texture];
  const { width, height } = photo.image as HTMLImageElement;
  const mesh = useRef<Mesh>(null);
  const small = useThree((s) => phone(s.size.width));
  const material = useMemo(() => {
    photo.colorSpace = SRGBColorSpace; photo.anisotropy = 4; map.minFilter = LinearMipmapLinearFilter; map.generateMipmaps = true; // the vertex shader reads a blurred level, so edges bend instead of tearing
    return new ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, uniforms: { photo: { value: photo }, map: { value: map }, ground: { value: new Color(slide.colour) }, light: { value: new Vector2() }, px: { value: new Vector2(3 / 512, 3 / 340) }, feather: { value: new Vector2(.34, .1) }, show: { value: 0 }, lift: { value: 1.25 } } });
  }, [photo, map, slide.colour]);
  const h = small ? 3.05 : 4.75, w = (h * width) / height;
  useFrame(() => {
    const m = mesh.current; if (!m) return;
    const o = index - progress.current, a = Math.abs(o);
    m.visible = a < 1.15; if (!m.visible) return;
    m.position.set((small ? 0 : 1.35) + o * SPACING * .82, (small ? .95 : 0) - a * .35, -a * 2.4);
    m.rotation.set(0, -o * .85, o * -.09); m.scale.setScalar(1 - a * .12);
    material.uniforms.show!.value = 1 - MathUtils.smoothstep(a, .25, .95);
    material.uniforms.light!.value.copy(light.current);
    (material.uniforms.feather!.value as Vector2).set(small ? .12 : .34, small ? .12 : .06);
  });
  return <mesh ref={mesh} material={material} renderOrder={1}><planeGeometry args={[w, h, 150, 100]} /></mesh>;
}
function Loose({ item: [slide, x, y, z, size, name], n, progress, still }: { item: (typeof LOOSE)[number]; n: number; progress: RefObject<number>; still: boolean }) {
  const g = useRef<Group>(null);
  const small = useThree((s) => phone(s.size.width));
  useFrame(({ clock }) => {
    const o = slide - progress.current, t = still ? n : clock.elapsedTime * .35 + n * 2, m = g.current;
    if (!m) return;
    m.visible = Math.abs(o) < 1.2; if (!m.visible) return;
    const k = small ? .5 : 1;
    m.position.set((small ? x * .5 - .1 : x + .4) + o * SPACING * 1.25, (small ? y * .62 + .85 : y) + Math.sin(t) * .07, z * k);
    m.rotation.set(t * .5 + o * 1.4, t * .4 + o * 2.2, n); m.scale.setScalar(size * (small ? .62 : 1));
  });
  return <group ref={g}><Scan name={name} /></group>;
}
function Steam({ progress, still }: { progress: RefObject<number>; still: boolean }) {
  const small = useThree((s) => phone(s.size.width));
  const material = useMemo(() => new ShaderMaterial({ vertexShader: "varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }", fragmentShader: STEAM, transparent: true, depthWrite: false, blending: NormalBlending, uniforms: { t: { value: 4 }, k: { value: 0 } } }), []);
  useFrame(({ clock }) => {
    const p = progress.current, near = SLIDES[Math.round(p)]!, off = Math.abs(p - Math.round(p));
    material.uniforms.t!.value = still ? 4 : clock.elapsedTime + 4; material.uniforms.k!.value = MathUtils.lerp(material.uniforms.k!.value, near.steam * Math.max(0, 1 - off * 3.2), .07);
  });
  return <mesh material={material} position={small ? [0, 1.35, 1] : [1.5, .75, 1]} renderOrder={2}><planeGeometry args={small ? [2.2, 2.4] : [3.4, 3.6]} /></mesh>;
}
function Rig({ light, still }: { light: RefObject<Vector2>; still: boolean }) {
  const at = useMemo(() => new Vector3(), []);
  useFrame(({ camera, pointer }, d) => {
    const x = still ? 0 : pointer.x, y = still ? 0 : pointer.y;
    camera.position.x = MathUtils.damp(camera.position.x, x * .75, 2.6, d); camera.position.y = MathUtils.damp(camera.position.y, y * .42, 2.6, d); camera.lookAt(at);
    light.current.x = MathUtils.damp(light.current.x, still ? -.35 : -.35 + x * .7, 3, d); light.current.y = MathUtils.damp(light.current.y, .45 + y * .4, 3, d);
  });
  return null;
}

export default function HeroStage({ progress, still, active, onReady }: { progress: RefObject<number>; still: boolean; active: boolean; onReady: () => void }) {
  const light = useRef(new Vector2(-.35, .45));
  const [dpr, setDpr] = useState<number | [number, number]>([1, 1.6]);
  return (
    <Canvas camera={{ position: [0, 0, 7], fov: 35 }} dpr={dpr} frameloop={active ? "always" : "never"} gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }} onCreated={onReady} aria-hidden>
      <PerformanceMonitor flipflops={1} onDecline={() => setDpr((d) => (Array.isArray(d) ? 1 : .7))} onFallback={() => setDpr(.7)} />
      <directionalLight position={[-3, 5, 5]} intensity={2.4} color="#fff0da" /><directionalLight position={[5, -1, 3]} intensity={.8} color="#ff9a55" />
      <Environment resolution={64} frames={1}><Lightformer form="rect" intensity={2.6} color="#fff2de" position={[-4, 4, 4]} scale={[5, 4, 1]} /><Lightformer form="rect" intensity={1.1} color="#ffb070" position={[6, 0, 2]} scale={[2, 6, 1]} /></Environment>
      <Rig light={light} still={still} />
      {SLIDES.map((s, i) => <Suspense key={s.slug} fallback={null}><Dish index={i} progress={progress} light={light} /></Suspense>)}
      <Suspense fallback={null}>{LOOSE.map((item, n) => <Loose key={n} n={n} item={item} progress={progress} still={still} />)}</Suspense>
      <Steam progress={progress} still={still} />
    </Canvas>
  );
}
preload("lime", "lemon", "ginger", "onion", "pomegranate");

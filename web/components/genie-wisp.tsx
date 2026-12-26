"use client";
import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

const FRAG = `precision highp float; uniform vec2 r; uniform float t, e;
float h(vec2 p){ vec3 q=fract(p.xyx*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); } // no sin(): some GPUs round it, which cuts lines through the steam
float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float v=0., a=.5; for(int i=0;i<5;i++){ v+=a*n(p); p=p*2.03+7.; a*=.5; } return v; }
void main(){
  vec2 u=(gl_FragCoord.xy-.5*r)/r.y; float s=t*(.35+e*.9);
  float y=u.y+.36, sway=(fbm(vec2(y*2.4-s*1.1, 3.))-.5)*.55*smoothstep(0.,.8,y);
  float w=mix(.035,.2,smoothstep(0.,.45,y))*(1.-smoothstep(.45,.86,y))+.004;
  float x=u.x-sway, f=fbm(vec2(x*7., y*4.5-s*2.4));
  float body=(1.-smoothstep(0., w*1.5, abs(x)*(.72+f*.7)))*smoothstep(-.02,.06,y);
  float strand=pow(max(0.,1.-abs(x-(f-.5)*.16)/(w+.01)),6.)*smoothstep(0.,.1,y)*(1.-smoothstep(.5,.85,y));
  float ember=exp(-dot(vec2(u.x,y)*vec2(1.,1.5),vec2(u.x,y)*vec2(1.,1.5))*230.)*(1.2+e*sin(t*7.)*.35);
  vec3 c=mix(vec3(.72,.24,.09), vec3(.96,.72,.40), clamp(y*1.7+f*.4,0.,1.));
  vec3 o=c*body*.62+vec3(1.,.9,.72)*strand*.55+vec3(1.,.55,.2)*ember;
  float a=clamp(body*.75+strand*.5+ember,0.,1.); gl_FragColor=vec4(o*a, a);
}`;

/** Genie: a wisp of steam off an ember. It burns brighter and quicker while it's working. Stops drawing when off screen. */
export function GenieWisp({ busy = false, className }: { busy?: boolean; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null), target = useRef(0);
  target.current = busy ? 1 : 0;
  useEffect(() => {
    const canvas = ref.current!, gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false });
    if (!gl) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const make = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const p = gl.createProgram()!; gl.attachShader(p, make(gl.VERTEX_SHADER, "attribute vec2 a; void main(){ gl_Position=vec4(a,0.,1.); }")); gl.attachShader(p, make(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(p); gl.useProgram(p);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.bindAttribLocation(p, 0, "a"); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const U = (n: string) => gl.getUniformLocation(p, n), ur = U("r"), ut = U("t"), ue = U("e");
    let frame = 0, visible = false, energy = 0, clock = 3, last = 0;
    const draw = (now: number) => {
      const d = Math.min(.05, (now - last) / 1000); last = now; energy += (target.current - energy) * Math.min(1, d * 3); clock += d * (1 + energy * .8);
      const k = Math.min(1.5, devicePixelRatio), w = Math.round(canvas.clientWidth * k), h = Math.round(canvas.clientHeight * k);
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      gl.viewport(0, 0, w, h); gl.uniform2f(ur, w, h); gl.uniform1f(ut, clock); gl.uniform1f(ue, energy); gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (visible && !still) frame = requestAnimationFrame(draw);
    };
    const watch = new IntersectionObserver(([x]) => { const on = !!x?.isIntersecting; if (on && !visible) { visible = true; last = performance.now(); frame = requestAnimationFrame(draw); } else if (!on) { visible = false; cancelAnimationFrame(frame); } });
    watch.observe(canvas);
    return () => { visible = false; cancelAnimationFrame(frame); watch.disconnect(); };
  }, []);
  return <canvas ref={ref} aria-hidden className={cn("pointer-events-none", className)} />;
}

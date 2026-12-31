/** Final picture: soft contact shading where surfaces meet, a gentle glow around very bright spots, then the camera-like tone curve. Medium and high graphics only. */
import * as THREE from 'three';
export class Post {
  private rt: THREE.WebGLRenderTarget | null = null; private ao: THREE.WebGLRenderTarget | null = null; private gl: THREE.WebGLRenderTarget[] = []; private scene = new THREE.Scene(); private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private quad: THREE.Mesh; private A: THREE.ShaderMaterial; private B: THREE.ShaderMaterial; private C: THREE.ShaderMaterial; on = false;
  constructor(private r: THREE.WebGLRenderer) {
    const vs = 'varying vec2 u; void main(){ u=uv; gl_Position=vec4(position.xy,0.,1.); }', mk = (fragmentShader: string, uniforms: any) => new THREE.ShaderMaterial({ vertexShader: vs, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false });
    const depth = 'uniform highp sampler2D dep; uniform float n_,f_; float z(vec2 p){ float d=texture2D(dep,p).r; return n_*f_/(f_-d*(f_-n_)); }';
    this.A = mk(`varying vec2 u; uniform vec2 px,tanF; ${depth}
vec3 P(vec2 p){ p=(floor(p/px)+.5)*px; return vec3((p*2.-1.)*tanF,-1.)*z(p); }
void main(){ vec2 e=(floor(u/px+.25)+.5)*px; float c=z(e); if(c>420.){ gl_FragColor=vec4(1.); return; } vec3 o=P(e), r=P(e+vec2(px.x,0.))-o, l=o-P(e-vec2(px.x,0.)), t=P(e+vec2(0.,px.y))-o, b=o-P(e-vec2(0.,px.y)); vec3 dx=abs(r.z)<abs(l.z)?r:l, dy=abs(t.z)<abs(b.z)?t:b; vec3 n=normalize(cross(dx,dy)); 
 float phi=6.2831*fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))), s=0.; for(int i=0;i<14;i++){ float q=(float(i)+.5)/14., a=phi+float(i)*2.39996, w=mix(.12,2.4,q*q)*(1.+c*.012); vec2 k=vec2(cos(a),sin(a))*w/(c*tanF)*.5; if(max(abs(k.x),abs(k.y))<px.x) continue; vec3 v=P(e+k)-o; float d2=dot(v,v), h=dot(v,n)/sqrt(d2+1e-4); s+=max(0.,h-.12-c*.0006)*(1.-smoothstep(w*w*1.2,w*w*5.,d2)); }
 float a=clamp(1.-s/14.*2.1,0.,1.); gl_FragColor=vec4(mix(a,1.,smoothstep(160.,420.,c)),0.,0.,1.); }`, { dep: { value: null }, n_: { value: .1 }, f_: { value: 1000 }, px: { value: new THREE.Vector2() }, tanF: { value: new THREE.Vector2() } });
    this.B = mk('varying vec2 u; uniform sampler2D src; uniform vec2 dir; uniform float cut; void main(){ vec3 s=vec3(0.); float w=0.; for(int i=-5;i<=5;i++){ float k=exp(-float(i*i)*.09); vec3 c=min(texture2D(src,u+dir*float(i)).rgb,vec3(12.)); s+=max(c-cut,0.)*k; w+=k; } gl_FragColor=vec4(s/w,1.); }', { src: { value: null }, dir: { value: new THREE.Vector2() }, cut: { value: 0 } });
    this.C = mk(`varying vec2 u; uniform sampler2D src,ao,glow; uniform vec2 apx; uniform float expo,aoK; ${depth}
vec3 aces(vec3 c){ mat3 a=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777), b=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602); c=a*c*expo/.6; c=(c*(c+.0245786)-.000090537)/(c*(.983729*c+.4329510)+.238081); return clamp(b*c,0.,1.); }
void main(){ vec3 c=texture2D(src,u).rgb; float z0=z(u), s=0., w=0.; for(int i=-1;i<=2;i++) for(int j=-1;j<=2;j++){ vec2 q=u+(vec2(float(i),float(j))-.5)*apx; float k=1./(.02+abs(z(q)-z0)/z0*8.); s+=texture2D(ao,q).r*k; w+=k; } float a=mix(1.,s/w,aoK); c*=mix(vec3(a),vec3(1.),dot(c,vec3(.33))>4.?1.:0.); c+=texture2D(glow,u).rgb*.10; c=aces(c); c=mix(c*12.92,1.055*pow(max(c,vec3(1e-5)),vec3(1./2.4))-.055,step(.0031308,c)); c+=(fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))))-.5)/255.; gl_FragColor=vec4(c,1.); }`, { src: { value: null }, ao: { value: null }, glow: { value: null }, dep: { value: null }, n_: { value: .1 }, f_: { value: 1000 }, apx: { value: new THREE.Vector2() }, expo: { value: 1 }, aoK: { value: .9 } });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.C); this.quad.frustumCulled = false; this.scene.add(this.quad);
  }
  size() {
    for (const t of [this.rt, this.ao, ...this.gl]) t?.dispose(); this.rt?.depthTexture?.dispose(); this.rt = this.ao = null; this.gl = []; if (!this.on) return; const v = this.r.getDrawingBufferSize(new THREE.Vector2()), w = Math.max(2, v.x), h = Math.max(2, v.y), T = { type: THREE.HalfFloatType, depthBuffer: false };
    this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) }); this.ao = new THREE.WebGLRenderTarget(w >> 1, h >> 1, { depthBuffer: false }); this.gl = [0, 1].map(() => new THREE.WebGLRenderTarget(w >> 3, h >> 3, T));
  }
  private pass(m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) { this.quad.material = m; this.r.setRenderTarget(to); this.r.render(this.scene, this.cam); }
  render(scene: THREE.Scene, cam: THREE.PerspectiveCamera, expo: number) {
    if (!this.on || !this.rt || !this.ao) { this.r.toneMappingExposure = expo; this.r.render(scene, cam); return; } const { r, rt, ao, gl, A, B, C } = this; r.setRenderTarget(rt); r.render(scene, cam); const calls = { ...r.info.render }, t = Math.tan(cam.fov * Math.PI / 360);
    for (const m of [A, C]) { m.uniforms.dep.value = rt.depthTexture; m.uniforms.n_.value = cam.near; m.uniforms.f_.value = cam.far; } A.uniforms.px.value.set(1 / rt.width, 1 / rt.height); A.uniforms.tanF.value.set(t * cam.aspect, t); this.pass(A, ao);
    B.uniforms.src.value = rt.texture; B.uniforms.cut.value = 2.2; B.uniforms.dir.value.set(2.2 / gl[0].width, 0); this.pass(B, gl[0]); B.uniforms.src.value = gl[0].texture; B.uniforms.cut.value = 0; B.uniforms.dir.value.set(0, 2.2 / gl[0].height); this.pass(B, gl[1]);
    C.uniforms.src.value = rt.texture; C.uniforms.ao.value = ao.texture; C.uniforms.glow.value = gl[1].texture; C.uniforms.apx.value.set(1 / ao.width, 1 / ao.height); C.uniforms.expo.value = expo; this.pass(C, null); Object.assign(r.info.render, calls);
  }
}

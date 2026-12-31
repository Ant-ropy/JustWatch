
(() => {
  const root=document.getElementById('dbv-login');
  const scene=root.querySelector('.scene');
  const lamp=root.querySelector('.lamp-button');
  const reset=root.querySelector('.reset');
  const skip=root.querySelector('.skip');
  const form=root.querySelector('.form');
  const note=root.querySelector('.note');
  const hint=root.querySelector('.hint');
  const waxCanvas=root.querySelector('.wax-canvas');
  const gooCanvas=root.querySelector('.goo');
  const washCanvas=root.querySelector('.wash');
  const splatCanvas=root.querySelector('.splat-drops');
  const washCtx=washCanvas.getContext('2d');
  const dpr=Math.min(2,Math.max(1,window.devicePixelRatio||1));
  const fieldScale=(w,h)=>Math.min(dpr,1.25,Math.sqrt(1050000/Math.max(1,w*h)));
  const reduce=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
  const MAX_REVEAL_MS=2600;
  let revealTimer=0,launchTime=0;

  // WebGL 1 studio lighting, analytic lathe silhouette and ray-marched,
  // refracted 3D wax. No libraries, textures, or external requests.
  const LAMP_FRAGMENT=`#version 100
precision highp float;
uniform vec2 u_resolution;
uniform float u_time;
uniform float u_power;
uniform vec2 u_view;
uniform vec4 u_blobs[9];

float sat(float x){return clamp(x,0.,1.);}
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float lerpProfile(float y,float a,float b,float ra,float rb){return mix(ra,rb,sat((y-a)/(b-a)));}
float profile(float y){
  if(y< -1.65)return .55;
  if(y< -1.60)return lerpProfile(y,-1.65,-1.60,.55,.625);
  if(y< -1.53)return .625;
  if(y< -1.23)return lerpProfile(y,-1.53,-1.23,.625,.40);
  if(y< -1.13)return lerpProfile(y,-1.23,-1.13,.40,.405);
  if(y< -.89)return lerpProfile(y,-1.13,-.89,.405,.565);
  if(y< -.81)return lerpProfile(y,-.89,-.81,.565,.565);
  if(y< -.74)return lerpProfile(y,-.81,-.74,.565,.54);
  if(y< .94)return lerpProfile(y,-.74,.94,.54,.275);
  if(y< 1.10)return lerpProfile(y,.94,1.10,.275,.257);
  if(y< 1.15)return lerpProfile(y,1.10,1.15,.257,.29);
  if(y< 1.54)return lerpProfile(y,1.15,1.54,.29,.245);
  if(y< 1.61)return lerpProfile(y,1.54,1.61,.245,.21);
  return .21;
}
float body(vec3 p){return max(length(p.xz)-profile(p.y),max(p.y-1.61,-1.65-p.y));}
vec3 bodyNormal(vec3 p){
  if(p.y>1.606)return vec3(0.,1.,0.);
  if(p.y< -1.646)return vec3(0.,-1.,0.);
  float s=(profile(p.y+.003)-profile(p.y-.003))/.006;
  return normalize(vec3(normalize(p.xz).x,-s,normalize(p.xz).y));
}
float smin(float a,float b,float k){float h=sat(.5+.5*(b-a)/k);return mix(b,a,h)-k*h*(1.-h);}
float waxSDF(vec3 p){
  float d=10.;
  for(int i=0;i<9;i++){
    vec4 blob=u_blobs[i];
    vec3 q=p-blob.xyz;
    q.y*=.88+0.09*sin(float(i)*4.13+u_time*.50);
    float bi=length(q)-blob.w;
    d=smin(d,bi,.085);
  }
  // The molten wax reservoir at the bottom merges naturally with passing blobs.
  vec3 b=p-vec3(0.,-.78,0.);
  b.y*=2.9;
  d=smin(d,length(b)-.465,.08);
  return d;
}
vec3 waxNormal(vec3 p){
  vec2 e=vec2(.003,0.);
  return normalize(vec3(waxSDF(p+e.xyy)-waxSDF(p-e.xyy),waxSDF(p+e.yxy)-waxSDF(p-e.yxy),waxSDF(p+e.yyx)-waxSDF(p-e.yyx)));
}
float softRect(float x,float center,float w,float feather){
  return 1.-smoothstep(w,w+feather,abs(x-center));
}
float stripe(float x,float center,float w){return exp(-pow((x-center)/w,2.));}
vec3 environment(vec3 r){
  // Softbox reflections from the left and a narrower edge light from the right.
  float box=softRect(r.x,-.53,.105,.09)*(.65+.35*softRect(r.y,.18,.65,.24))*smoothstep(-.2,.28,r.z);
  float rim=softRect(r.x,.72,.052,.09)*(.35+.65*softRect(r.y,.08,.55,.45));
  float fill=softRect(r.x,-.04,.63,.24)*.085;
  float strip=stripe(r.x,-.71,.035)*.32;
  return vec3(.025,.031,.028)+box*vec3(.59,.66,.65)+rim*vec3(.26,.32,.30)+fill+strip*vec3(.9,1.,.95);
}
vec3 metal(vec3 p,vec3 n,vec3 rd){
  vec3 r=reflect(rd,n);
  float f=pow(1.-sat(dot(n,-rd)),2.);
  vec3 col=vec3(.034,.041,.038)+environment(r)*(.54+f*.37);
  float brush=(hash(vec2(floor(p.y*860.),floor(p.x*120.)))-.5)*.025;
  col+=brush+sin(p.y*1270.)*.005;
  col*=.85+.15*sat(n.y+.3);
  // Fine machined grooves at the sloping lower body and upper cap.
  float groove=0.;
  groove=max(groove,1.-smoothstep(.002,.009,abs(p.y+1.59)));
  groove=max(groove,1.-smoothstep(.002,.006,abs(p.y+.85)));
  groove=max(groove,1.-smoothstep(.0015,.005,abs(p.y-1.155)));
  groove=max(groove,1.-smoothstep(.002,.009,abs(p.y-1.56)));
  col*=1.-groove*.62;
  // Warm reflected light from the glass, fading down the black nickel.
  float reflected=exp(-abs(p.y+.80)*11.)+exp(-abs(p.y-1.12)*12.);
  col+=vec3(.19,.45,.035)*reflected*(.28+.72*sat(n.y+.3))*u_power;
  // A real-looking inset power button, seen only on the front of the housing.
  if(p.z>0.){
    vec2 b=vec2(p.x,p.y+1.44);
    float circle=length(b),button=1.-smoothstep(.073,.084,circle);
    col=mix(col,vec3(.019,.025,.019)+environment(r)*.19,button);
    float ring=1.-smoothstep(.002,.006,abs(circle-.077));
    col=mix(col,vec3(.38,.44,.38)*(.3+.7*sat(-b.y*8.+.5)),ring);
    float arc=(1.-smoothstep(.002,.007,abs(circle-.035)))*smoothstep(.012,.018,abs(b.x)+max(0.,-b.y));
    float line=(1.-smoothstep(.003,.008,abs(b.x)))*smoothstep(-.004,.003,b.y)*(1.-smoothstep(.039,.046,b.y));
    float icon=sat(arc+line);
    col+=vec3(.40,.98,.06)*icon*(.2+.8*u_power);
    col+=vec3(.07,.18,.01)*exp(-circle*circle*220.)*u_power;
  }
  return col;
}
vec3 glass(vec3 p,vec3 n,vec3 rd){
  // Green transparent liquid. Model entry refraction and depth absorption
  // before shading the surfaces of the moving, merged wax volumes.
  vec3 ray=refract(rd,n,1./1.19);
  vec3 start=p+ray*.017;
  float t=.015,hit=0.,depth=0.;
  vec3 q=start;
  for(int i=0;i<46;i++){
    q=start+ray*t;
    if(t>1.37||body(q)>.005||q.y>1.111||q.y<-.79)break;
    float d=waxSDF(q);
    depth=t;
    if(d<.004){hit=1.;break;}
    t+=max(.009,min(.12,d*.70));
  }
  float side=sat(length(p.xz)/max(profile(p.y),.01));
  float l=sat((p.y+.78)/1.90);
  float source=exp(-max(0.,p.y+.77)*2.7);
  float front=sat(dot(n,-rd));
  vec3 col=mix(vec3(.035,.10,.01),vec3(.32,.65,.033),source*.86)*(.27+.73*u_power);
  col*=.74+front*.27;
  col+=vec3(.06,.22,.013)*pow(1.-front,3.)*u_power;
  if(hit>.5){
    vec3 wn=waxNormal(q);
    float diffuse=sat(dot(wn,normalize(vec3(-.65,.36,.85))));
    float underside=sat(-wn.y*.8+.19);
    float rim=pow(1.-sat(dot(wn,-ray)),2.4);
    float spec=pow(sat(dot(reflect(ray,wn),normalize(vec3(-.56,.32,.82)))),22.);
    float bright=exp(-max(0.,q.y+.77)*1.35);
    vec3 waxcol=mix(vec3(.18,.48,.006),vec3(.58,1.62,.025),.25+.75*diffuse);
    waxcol+=vec3(.52,1.08,.025)*bright*(.25+.65*underside);
    waxcol+=rim*vec3(.36,.95,.035)+spec*vec3(1.1,1.35,.70)*.68;
    waxcol*=.13+1.44*u_power;
    col=mix(col,waxcol,exp(-depth*.32)*.95);
  }
  vec3 refl=reflect(rd,n);
  float fresnel=pow(1.-front,4.);
  vec3 env=environment(refl);
  col+=env*(.13+.74*fresnel);
  float thin=stripe(refl.x,-.71,.035)*smoothstep(-.4,.9,refl.z);
  col+=vec3(.68,.88,.63)*thin*.30;
  // Specular meniscus where liquid meets the clear top of the glass.
  float meniscus=1.-smoothstep(.005,.015,abs(p.y-1.064));
  col+=vec3(.38,.58,.24)*meniscus*.44;
  // A small clear air gap and the glowing, thick glass at the bottom.
  if(p.y>1.064)col=mix(col,vec3(.045,.08,.037)+env*.30,.64);
  float bottom=exp(-pow((p.y+.768)/.043,2.));
  col+=vec3(.90,1.70,.22)*bottom*u_power*.60;
  // Directional glass edge shading, creating depth without a flat outline.
  col*=.87+.13*front;
  return col;
}
void main(){
  vec2 uv=(gl_FragCoord.xy-.5*u_resolution)/u_resolution.y;
  // Orthographic studio camera: slightly above the base, with restrained yaw.
  vec3 forward=normalize(vec3(u_view.x*.11,.07+u_view.y*.025,1.));
  vec3 right=normalize(cross(vec3(0.,1.,0.),forward));
  vec3 up=cross(forward,right);
  vec3 ro=forward*4.+right*(uv.x*3.85)+up*(uv.y*3.85);
  vec3 rd=-forward;
  // Reject empty pixels before raymarching.
  if(abs(uv.x*3.85)>.74||abs(uv.y*3.85)>1.77){gl_FragColor=vec4(0.);return;}
  float t=3.19;vec3 p=ro+rd*t;float d=1.;bool hit=false;
  for(int i=0;i<52;i++){
    p=ro+rd*t;d=body(p);
    if(d<.0024){hit=true;break;}
    t+=max(.003,d*.56);
    if(t>4.85)break;
  }
  if(!hit){gl_FragColor=vec4(0.);return;}
  vec3 n=bodyNormal(p);
  vec3 col=p.y>-.812&&p.y<1.115?glass(p,n,rd):metal(p,n,rd);
  // Gentle filmic compression preserves the vivid lime and polished highlights.
  col=col/(.78+col);
  col=pow(max(col,0.),vec3(.86));
  gl_FragColor=vec4(clamp(col,0.,1.),1.);
}
`;
  const LAMP_VERTEX='attribute vec2 a_position;void main(){gl_Position=vec4(a_position,0.,1.);}';
  class LampRenderer{
    constructor(){
      this.canvas=root.querySelector('.lamp-render');this.mirror=root.querySelector('.lamp-reflection');
      this.gl=null;this.targetX=0;this.targetY=0;this.viewX=0;this.viewY=0;
      if(!this.canvas||!this.mirror)return;
      try{
        const gl=this.canvas.getContext('webgl',{alpha:true,antialias:false,premultipliedAlpha:false,preserveDrawingBuffer:false,powerPreference:'low-power'});
        if(!gl)return;
        const make=(type,source)=>{
          const shader=gl.createShader(type);gl.shaderSource(shader,source);gl.compileShader(shader);
          if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(shader)||'Shader unavailable');
          return shader;
        };
        const vs=make(gl.VERTEX_SHADER,LAMP_VERTEX),fs=make(gl.FRAGMENT_SHADER,LAMP_FRAGMENT);
        const program=gl.createProgram();gl.attachShader(program,vs);gl.attachShader(program,fs);
        gl.bindAttribLocation(program,0,'a_position');gl.linkProgram(program);
        if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw new Error('3D lamp unavailable');
        gl.deleteShader(vs);gl.deleteShader(fs);gl.useProgram(program);
        const buf=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buf);
        gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
        this.gl=gl;
        const loc=name=>gl.getUniformLocation(program,name);
        this.res=loc('u_resolution');this.time=loc('u_time');this.power=loc('u_power');
        this.view=loc('u_view');this.blobs=loc('u_blobs[0]');
        this.data=new Float32Array(36);this.scale=Math.min(1.45,Math.max(.92,dpr));
        this.mirrorCtx=this.mirror.getContext('2d');
        this.resizeBuffer();
        this.canvas.addEventListener('webglcontextlost',()=>this.fallback());
        lamp.addEventListener('pointermove',event=>{
          if(launched||reduce||event.pointerType==='touch')return;
          const rect=lamp.getBoundingClientRect();
          this.targetX=clamp((event.clientX-rect.left)/rect.width*2-1,-1,1);
          this.targetY=clamp((event.clientY-rect.top)/rect.height*2-1,-1,1);
        });
        lamp.addEventListener('pointerleave',()=>{this.targetX=0;this.targetY=0});
        scene.classList.add('has-3d');this.canvas.hidden=false;this.mirror.hidden=false;
      }catch{this.fallback()}
    }
    fallback(){
      this.gl=null;scene.classList.remove('has-3d');
      if(this.canvas)this.canvas.hidden=true;if(this.mirror)this.mirror.hidden=true;
    }
    resizeBuffer(){
      const gl=this.gl;if(!gl)return;
      this.canvas.width=Math.round(288*this.scale);this.canvas.height=Math.round(480*this.scale);
      this.mirror.width=this.canvas.width;this.mirror.height=Math.round(this.canvas.height*.23);
      gl.viewport(0,0,this.canvas.width,this.canvas.height);
    }
    draw(particles,time,power=1){
      const gl=this.gl;if(!gl)return false;
      try{
        this.viewX+=(this.targetX-this.viewX)*.07;this.viewY+=(this.targetY-this.viewY)*.07;
        for(let i=0;i<9;i++){
          const p=particles[i],k=i*4;
          const y=1.08-p.y/156*1.84,w=.27+.27*p.y/156;
          const radius=p.r*.013;
          const x=(p.x-50)*.0108;
          const maxZ=Math.sqrt(Math.max(.001,Math.pow(Math.max(.04,w-radius*.68),2)-x*x));
          const z=clamp(Math.sin(i*2.2+time*.26)*.13,-maxZ,maxZ);
          this.data[k]=x;this.data[k+1]=y;this.data[k+2]=z;this.data[k+3]=radius;
        }
        gl.uniform2f(this.res,this.canvas.width,this.canvas.height);
        gl.uniform1f(this.time,time%1024);gl.uniform1f(this.power,power);
        gl.uniform2f(this.view,this.viewX,this.viewY);gl.uniform4fv(this.blobs,this.data);
        gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
        // Mirror the lower part of the glass and metal onto the studio floor.
        if(this.mirrorCtx&&power>.65){
          const c=this.mirrorCtx,w=this.canvas.width,h=this.canvas.height,rh=this.mirror.height;
          c.clearRect(0,0,w,rh);c.save();c.translate(0,rh);c.scale(1,-1);
          c.drawImage(this.canvas,0,Math.round(h*.71),w,Math.round(h*.23),0,0,w,rh);c.restore();
        }
        return true;
      }catch{this.fallback();return false}
    }
    lowerQuality(){if(this.gl&&this.scale>.83){this.scale=Math.max(.82,this.scale*.82);this.resizeBuffer()}}
  }
  const lampRenderer=new LampRenderer();

  // Scalar field: nearby blobs join into a continuous soft liquid surface.
  class LiquidSurface {
    constructor(canvas,w,h,scale,material='wax'){
      this.canvas=canvas;this.ctx=canvas.getContext('2d');
      this.scale=scale;this.material=material;this.resize(w,h);
    }
    resize(w,h,scale=this.scale){
      this.scale=scale;this.w=w;this.h=h;
      this.bw=Math.max(1,Math.round(w*this.scale));
      this.bh=Math.max(1,Math.round(h*this.scale));
      this.canvas.width=this.bw;this.canvas.height=this.bh;
      this.field=new Float32Array(this.bw*this.bh);
      this.pixels=this.ctx.createImageData(this.bw,this.bh);
    }
    draw(particles){
      const F=this.field,B=this.pixels.data,W=this.bw,H=this.bh;
      F.fill(0);const sx=W/this.w,sy=H/this.h;
      let minX=W,maxX=-1,minY=H,maxY=-1;
      for(const p of particles){
        if(p.active===false)continue;
        const cx=p.x*sx,cy=p.y*sy;
        const rx=p.r*1.92*(p.sx||1)*sx,ry=p.r*1.92*(p.sy||1)*sy;
        const x0=Math.max(0,Math.floor(cx-rx)),x1=Math.min(W-1,Math.ceil(cx+rx));
        const y0=Math.max(0,Math.floor(cy-ry)),y1=Math.min(H-1,Math.ceil(cy+ry));
        minX=Math.min(minX,x0);maxX=Math.max(maxX,x1);minY=Math.min(minY,y0);maxY=Math.max(maxY,y1);
        for(let y=y0;y<=y1;y++){
          const dy=(y-cy)/ry,dy2=dy*dy,offset=y*W;
          for(let x=x0;x<=x1;x++){
            const dx=(x-cx)/rx,t=1-dx*dx-dy2;
            if(t>0)F[offset+x]+=t*t*1.35;
          }
        }
      }
      this.ctx.clearRect(0,0,W,H);
      if(maxX<minX||maxY<minY)return;
      for(let y=minY;y<=maxY;y++) for(let x=minX;x<=maxX;x++){
        const i=y*W+x,f=F[i],j=i*4;
        if(f<=.25){B[j+3]=0;continue}
        // An emissive wax material with a rounded surface normal, warm inner
        // scattering, directional specular highlights and a translucent rim.
        const edge=clamp((f-.25)/.43,0,1),depth=clamp((f-.27)/1.12,0,1);
        const gx=F[y*W+Math.min(W-1,x+1)]-F[y*W+Math.max(0,x-1)];
        const gy=F[Math.min(H-1,y+1)*W+x]-F[Math.max(0,y-1)*W+x];
        const gain=this.scale*13;
        const nx=gx*gain,ny=gy*gain,nz=1;
        const norm=Math.hypot(nx,ny,nz);
        const diffuse=clamp((nx*.48+ny*.65+nz*.54)/norm,0,1);
        const sheen=Math.pow(clamp((nx*.30+ny*.44+nz*.846)/norm,0,1),18);
        const rim=Math.pow(1-edge,2),glow=.46+depth*.54;
        const pool=this.material!=='wax';
        const intensity=glow*(.57+.43*diffuse);
        B[j]=Math.round(clamp((pool?27:49)+intensity*142+sheen*110+rim*44,0,255));
        B[j+1]=Math.round(clamp(113+intensity*147+sheen*36+rim*50,0,255));
        B[j+2]=Math.round(clamp(7+intensity*55+sheen*125+rim*25,0,255));
        B[j+3]=Math.round(clamp((f-.25)/.13,0,1)*255);
      }
      this.ctx.putImageData(this.pixels,0,0,minX,minY,maxX-minX+1,maxY-minY+1);
    }
    clear(){this.ctx.clearRect(0,0,this.canvas.width,this.canvas.height)}
  }

  // Positive temperature increases buoyancy. Hot wax rises and cool wax sinks.
  const glassW=100,glassH=156;
  const waxSurface=new LiquidSurface(waxCanvas,glassW,glassH,3.3);
  let wax=[];
  function seedWax(){
    wax=[
      {x:38,y:142,r:15,vx:1,vy:-5,t:1},
      {x:62,y:145,r:17,vx:-2,vy:-6,t:1},
      {x:48,y:123,r:11,vx:4,vy:-17,t:.98},
      {x:47,y:81,r:14,vx:-3,vy:-12,t:.77},
      {x:51,y:52,r:9,vx:2,vy:-13,t:.58},
      {x:49,y:18,r:8,vx:2,vy:9,t:.14},
      {x:65,y:109,r:7,vx:-4,vy:8,t:.13},
      {x:33,y:100,r:4,vx:3,vy:14,t:.12},
      {x:59,y:67,r:3.1,vx:-1,vy:-9,t:.68}
    ];
  }
  function waxStep(dt,time){
    for(const p of wax){
      if(p.y>129)p.t=clamp(p.t+dt*.95,0,1);
      else if(p.y<39)p.t=clamp(p.t-dt*.7,0,1);
      else p.t=clamp(p.t-dt*.018,0,1);
      p.vy+=(.48-p.t)*100*dt;
      p.vx+=(Math.sin(p.y*.036+time*.85)*12+(50-p.x)*.2)*dt;
      const drag=Math.exp(-dt*.7);p.vx*=drag;p.vy*=drag;
      p.x+=clamp(p.vx,-25,25)*dt;p.y+=clamp(p.vy,-33,33)*dt;
    }
    // A short-range pressure force, attraction and viscosity keep wax blobby.
    for(let i=0;i<wax.length;i++)for(let j=i+1;j<wax.length;j++){
      const a=wax[i],b=wax[j],dx=b.x-a.x,dy=b.y-a.y;
      const d=Math.max(.01,Math.hypot(dx,dy)),rest=(a.r+b.r)*.66;
      if(d>rest*2.1)continue;
      const force=d<rest?-(rest-d)*18:(d-rest)*.7;
      const fx=force*dx/d*dt,fy=force*dy/d*dt;
      a.vx+=fx;b.vx-=fx;a.vy+=fy;b.vy-=fy;
      const v=(b.vy-a.vy)*.014;a.vy+=v;b.vy-=v;
    }
    for(const p of wax){
      // Tapered glass wall collision.
      p.y=clamp(p.y,p.r*.6,glassH-p.r*.65);
      const half=21+26*p.y/glassH,min=50-half+p.r*.57,max=50+half-p.r*.57;
      if(p.x<min){p.x=min;p.vx=Math.abs(p.vx)*.45}
      if(p.x>max){p.x=max;p.vx=-Math.abs(p.vx)*.45}
      if(p.y<=p.r*.6+.05){p.t=clamp(p.t-dt*.8,0,1);p.vy=Math.max(0,p.vy*.2)}
      if(p.y>=glassH-p.r*.65-.05){p.t=clamp(p.t+dt*.7,0,1);p.vy=Math.min(0,p.vy*.25)}
      const deform=clamp(Math.abs(p.vy)/33,0,1);
      p.sx=1-.10*deform;p.sy=1+.19*deform;
    }
  }

  let width=scene.clientWidth||360,height=scene.clientHeight||535;
  const gooSurface=new LiquidSurface(gooCanvas,width,height,fieldScale(width,height),'pool');
  let goo=[],launched=false,elapsed=0,last=0,raf=0,lastDraw=0;
  const splatSurface=new LiquidSurface(splatCanvas,width,height,fieldScale(width,height),'pool');
  let film=[],drops=[],outline=[],shape=null,splatAge=0,formBox=null,fullyRevealed=false,filmSettled=false,impacted=false;
  let randomState=1,launchOrigin=null,thrustMotes=[];
  function nextRandom(){randomState=(Math.imul(1664525,randomState)+1013904223)>>>0;return randomState/4294967296}
  const between=(a,b)=>a+(b-a)*nextRandom();
  const IMPACT_TIME=.43;
  let keyboardLaunch=false;
  const formFields=()=>Array.from(form.querySelectorAll('input,button'));
  function resizeWave(){
    const scale=Math.min(dpr,Math.sqrt(4500000/(width*height)));
    washCanvas.width=Math.round(width*scale);washCanvas.height=Math.round(height*scale);
    washCtx.setTransform(scale,0,0,scale,0,0);
    if(launched&&!form.hidden)measureForm();
  }
  function resize(){
    const w=scene.clientWidth||360,h=scene.clientHeight||535;
    if(w===width&&h===height)return;
    width=w;height=h;
    gooSurface.resize(width,height,fieldScale(width,height));
    splatSurface.resize(width,height,fieldScale(width,height));resizeWave();
    // On a responsive layout change, settle the transition rather than leave
    // a clipped form or misaligned splat on the new viewport.
    if(launched){
      filmSettled=true;impacted=true;drops=[];elapsed=8;
      seedGoo(true);gooSurface.draw(goo);splatSurface.clear();finishReveal();
      washCtx.clearRect(0,0,width,height);
    }
  }
  resizeWave();
  if(typeof ResizeObserver==='function')new ResizeObserver(resize).observe(scene);
  // Fixed-size particles, gravity, pressure, cohesion, viscosity and floor collision.
  function seedGoo(still=false){
    goo=[];const floor=height-34,center=width/2;
    const n=72,spread=Math.min(width*.43,365);
    for(let i=0;i<n;i++){
      const angle=i*2.3999632297;
      const r=6.5+(i%6)*1.65;
      if(still){
        const u=(i/(n-1)*2-1),row=i%4;
        const contour=.72+.21*Math.sin(u*6.5+.6)+.10*Math.cos(u*17);
        const size=r*(.72+.28*contour);
        goo.push({x:center+u*spread+(row-1.5)*4,y:floor-size*.54-row*3.7*contour,r:size,vx:0,vy:0,sx:1.55,sy:.68,active:true,delay:0});
      }else{
        goo.push({x:center+Math.cos(angle)*13,y:height*.46+100+Math.sin(angle)*8,r,
          vx:Math.cos(angle)*(80+(i%11)*22),vy:10+Math.sin(angle)*42,sx:1,sy:1,active:false,delay:.13+(i%18)*.012});
      }
    }
  }
  function gooStep(dt,time){
    const floor=height-34;
    for(const p of goo){
      if(!p.active){if(time<p.delay)continue;p.active=true}
      p.vy+=580*dt;
      const drag=Math.exp(-dt*.6);p.vx*=drag;p.vy*=drag;
      p.x+=p.vx*dt;p.y+=p.vy*dt;
    }
    // Solve particle density and keep neighboring drops gently cohesive.
    for(let pass=0;pass<3;pass++){
      for(let i=0;i<goo.length;i++){
        const a=goo[i];if(!a.active)continue;
        for(let j=i+1;j<goo.length;j++){
          const b=goo[j];if(!b.active)continue;
          let dx=b.x-a.x,dy=b.y-a.y;
          if(Math.abs(dx)>46||Math.abs(dy)>46)continue;
          if(dx===0&&dy===0)dx=.01;
          const d=Math.hypot(dx,dy),rest=(a.r+b.r)*.68;
          let correction=0;
          if(d<rest)correction=(rest-d)*.27;
          else if(d<rest*1.72)correction=-(d-rest)*.008;
          if(correction){const nx=dx/d,ny=dy/d;a.x-=nx*correction;a.y-=ny*correction;b.x+=nx*correction;b.y+=ny*correction;}
          if(pass===0&&d<rest*1.8){const vx=(b.vx-a.vx)*.023,vy=(b.vy-a.vy)*.023;a.vx+=vx;b.vx-=vx;a.vy+=vy;b.vy-=vy;}
        }
      }
      for(const p of goo){
        if(!p.active)continue;
        const radius=p.r*.62;
        if(p.x<radius+8){p.x=radius+8;p.vx=Math.abs(p.vx)*.15}
        if(p.x>width-radius-8){p.x=width-radius-8;p.vx=-Math.abs(p.vx)*.15}
        if(p.y>floor-radius){p.y=floor-radius;p.vy=-Math.abs(p.vy)*.06;p.vx*=.92;}
      }
    }
    for(const p of goo){
      if(!p.active)continue;
      const flat=clamp((p.y-(floor-35))/25,0,1);
      p.sx=1+flat*.68;p.sy=1-flat*.48;
    }
  }
  // Slime impacts the glass, expands outward, sticks, then drains under gravity.
  // A viscous film has independently moving top/bottom edges. Its receding edge
  // is also the clipping boundary for the login, so clearing wax reveals it.
  function measureForm(){
    const r=form.getBoundingClientRect(),sceneRect=scene.getBoundingClientRect();
    formBox={left:r.left-sceneRect.left,top:r.top-sceneRect.top,width:r.width,height:r.height};
  }
  // Build a different continuous splat silhouette for every launch. Each arm
  // is a tapered neck with a rounded, irregular bulb, not a generic star.
  function makeSplat(){
    randomState=(Math.floor(Math.random()*4294967296)>>>0)||1;
    const TAU=Math.PI*2,n=8+Math.floor(between(0,6));
    const weights=Array.from({length:n},()=>between(.48,1.6)),sum=weights.reduce((a,b)=>a+b,0);
    const gaps=weights.map(w=>w/sum*TAU),phase=between(0,TAU);
    const corePhase=between(0,TAU),corePhase2=between(0,TAU);
    const core=(a)=>.66+.12*Math.sin(a*2+corePhase)+.10*Math.sin(a*3+corePhase2)+.055*Math.cos(a*5+corePhase);
    const polar=(a,r)=>({x:Math.cos(a)*r,y:Math.sin(a)*r});
    const add=(a,b,k=1)=>({x:a.x+b.x*k,y:a.y+b.y*k});
    const lerp=(a,b,t)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
    const points=[],arms=[];
    let a=phase;
    for(let i=0;i<n;i++){
      const prev=gaps[(i+n-1)%n],next=gaps[i],half=Math.min(prev,next)*between(.27,.40);
      const tilt=between(-half*.42,half*.42);
      const kind=nextRandom();
      const length=Math.max(core(a)+.12,kind>.65?between(1.19,1.65):kind>.25?between(.96,1.20):between(.78,.96));
      const bulb=Math.min(between(.07,.22)* (kind<.23?1.3:1),Math.min(prev,next)*length*.42);
      arms.push({a,half,tilt,length,bulb});a+=next;
    }
    function cubic(a,b,c,d,n=8){
      for(let i=1;i<=n;i++){const t=i/n,u=1-t;
        points.push({x:u*u*u*a.x+3*u*u*t*b.x+3*u*t*t*c.x+t*t*t*d.x,
          y:u*u*u*a.y+3*u*u*t*b.y+3*u*t*t*c.y+t*t*t*d.y});}
    }
    for(let i=0;i<arms.length;i++){
      const o=arms[i],start=o.a-o.half,end=o.a+o.half;
      const A=polar(start,core(start)),B=polar(end,core(end));
      if(i===0)points.push(A);
      const D=polar(o.a+o.tilt,1),T={x:-D.y,y:D.x},C=polar(o.a+o.tilt,o.length);
      const L=add(C,T,-o.bulb),R=add(C,T,o.bulb*between(.86,1.13)),O=add(C,D,o.bulb*between(.96,1.28));
      const neck=between(.09,.19);
      // Rounded shoulders lead into a narrow stem, then a wide milky tip.
      cubic(A,add(lerp(A,C,.49),T,neck*.22),add(L,D,-o.bulb*.95),L,9);
      cubic(L,add(L,D,o.bulb*.55),add(O,T,-o.bulb*.58),O,7);
      cubic(O,add(O,T,o.bulb*.58),add(R,D,o.bulb*.55),R,7);
      cubic(R,add(R,D,-o.bulb*.92),add(lerp(B,C,.48),T,-neck*.23),B,9);
      const next=arms[(i+1)%arms.length],nextStart=next.a-next.half+(i===arms.length-1?TAU:0);
      for(let k=1;k<=Math.max(4,Math.ceil((nextStart-end)/.075));k++){
        const count=Math.max(4,Math.ceil((nextStart-end)/.075)),angle=end+(nextStart-end)*k/count;
        points.push(polar(angle,core(angle)));
      }
    }
    const minX=Math.min(...points.map(q=>q.x)),maxX=Math.max(...points.map(q=>q.x));
    const minY=Math.min(...points.map(q=>q.y)),maxY=Math.max(...points.map(q=>q.y));
    // Much larger than the login card: irregularly offset on the glass,
    // with space at the edges for scattered satellite droplets.
    const w=Math.min(width-8,Math.max(formBox.width+90,Math.min(1240,width*.86)));
    const h=Math.min(height-28,Math.max(formBox.height+72,height*.77));
    const left=clamp(width/2-w/2+between(-width*.037,width*.037),4,width-w-4);
    const top=clamp(height*.43-h/2+between(-22,15),6,height-h-12);
    shape={left,width:w,top,height:h,cx:left+w/2,cy:top+h/2};
    outline=points.map(q=>({x:left+(q.x-minX)/(maxX-minX)*w,y:top+(q.y-minY)/(maxY-minY)*h}));
    // Measure the outline's upper/lower liquid envelope in vertical columns.
    // Deforming these columns keeps the original irregular contour during drainage.
    film=[];
    const columns=75;
    for(let i=0;i<=columns;i++){
      const x=left+w*clamp(i/columns,.0005,.9995),ys=[];
      for(let j=0;j<outline.length;j++){
        const a=outline[j],b=outline[(j+1)%outline.length];
        if((a.x<=x&&b.x>x)||(b.x<=x&&a.x>x)){
          const t=(x-a.x)/(b.x-a.x);ys.push(a.y+(b.y-a.y)*t);
        }
      }
      if(!ys.length){
        const nearest=outline.reduce((best,q)=>Math.abs(q.x-x)<Math.abs(best.x-x)?q:best,outline[0]);
        ys.push(nearest.y);
      }
      const t=Math.min(...ys),b=Math.max(...ys)+.05;
      film.push({top:t,bottom:b,baseTop:t,baseBottom:b,topV:0,bottomV:0,adhesion:between(.30,1.35),settled:false});
    }
    for(const point of outline){
      const f=clamp((point.x-left)/w,0,1)*(film.length-1),i=Math.floor(f),a=film[i],b=film[Math.min(film.length-1,i+1)],t=f-i;
      const y0=a.baseTop+(b.baseTop-a.baseTop)*t,y1=a.baseBottom+(b.baseBottom-a.baseBottom)*t;
      point.rel=clamp((point.y-y0)/Math.max(.1,y1-y0),0,1);
    }
  }
  function seedFilm(){
    measureForm();film=[];drops=[];splatAge=0;filmSettled=false;impacted=false;
    makeSplat();
    thrustMotes=Array.from({length:28},()=>({a:between(-1,1),delay:between(.09,.27),speed:between(135,370),r:between(1.2,4.8)}));
  }
  function impact(){
    if(impacted)return;impacted=true;
    const cx=shape.cx,cy=shape.cy;
    // Detached, differently sized drops use random directions, adhesion and speed.
    // Fast satellites break away from the main shape; slower beads merge into it.
    for(let i=0;i<46;i++){
      const theta=between(0,Math.PI*2),satellite=i<27;
      const diameter=2/Math.sqrt(Math.pow(Math.cos(theta)/(shape.width*.5),2)+Math.pow(Math.sin(theta)/(shape.height*.5),2));
      const travel=diameter*.5*(satellite?between(.84,1.29):between(.36,.82));
      const speed=travel*8.7;
      const r=(satellite?between(1.9,8.2):between(4,13))*clamp(width/780,.68,1.23);
      drops.push({x:cx+Math.cos(theta)*6,y:cy+Math.sin(theta)*6,r,
        vx:Math.cos(theta)*speed,vy:Math.sin(theta)*speed,release:between(.32,1.48),
        sx:1,sy:1,active:true,adhesion:between(.38,1.24)});
    }
  }
  function filmAt(t){
    const f=clamp(t,0,1)*(film.length-1),i=Math.floor(f),a=film[i],b=film[Math.min(film.length-1,i+1)];
    return a.top+(b.top-a.top)*(f-i);
  }
  function finishReveal(){
    if(fullyRevealed)return;
    fullyRevealed=true;clearTimeout(revealTimer);cancelAnimationFrame(raf);
    // Unlock all controls atomically, remove the invisible lamp from the hit
    // testing stack, and discontinue render/physics work before typing starts.
    scene.classList.add('ready');
    form.style.clipPath='none';form.removeAttribute('aria-hidden');
    formFields().forEach(el=>{el.disabled=false});reset.hidden=false;skip.hidden=true;
    filmSettled=true;drops=[];
    seedGoo(true);gooSurface.draw(goo);
    if(keyboardLaunch)form.elements.username.focus({preventScroll:true});
  }
  function updateReveal(){
    if(!formBox||!film.length||fullyRevealed)return;
    const {width:w,height:h,top}=formBox;
    if(splatAge<.40){form.style.clipPath='polygon(0 0,100% 0,100% 0,0 0)';return}
    const v=['0px 0px',w+'px 0px'];let min=Infinity;
    for(let i=28;i>=0;i--){
      const t=i/28,filmPosition=(formBox.left+t*w-shape.left)/shape.width,edge=clamp(filmAt(filmPosition)-top-3,0,h);
      v.push((w*t).toFixed(1)+'px '+edge.toFixed(1)+'px');min=Math.min(min,edge);
    }
    form.style.clipPath='polygon('+v.join(',')+')';
    const button=form.querySelector('.signin').getBoundingClientRect();
    const sceneTop=scene.getBoundingClientRect().top;
    const threshold=clamp(button.bottom-sceneTop-top+5,0,h);
    if(min>=threshold-.5)finishReveal();
  }
  function splatStep(dt,time){
    if(time<IMPACT_TIME)return;
    impact();splatAge+=dt;
    const floor=height-34;
    // The film first sticks to the screen, then gravity pulls its irregular edge down.
    if(!filmSettled&&splatAge>.34){
      const tops=film.map(n=>n.top),bottoms=film.map(n=>n.bottom);
      for(let i=0;i<film.length;i++){
        const n=film[i],j=Math.max(0,i-1),k=Math.min(film.length-1,i+1);
        const accel=clamp(height/700,.8,1.65);
        const aTop=(235+n.adhesion*245)*accel+((tops[j]+tops[k])*.5-n.top)*12;
        const aBottom=(335+n.adhesion*247)*accel+((bottoms[j]+bottoms[k])*.5-n.bottom)*8;
        n.topV=(n.topV+aTop*dt)*Math.exp(-dt*.70);
        n.bottomV=(n.bottomV+aBottom*dt)*Math.exp(-dt*.58);
        n.top=Math.min(floor,n.top+n.topV*dt);
        n.bottom=Math.min(floor+2,Math.max(n.top+3,n.bottom+n.bottomV*dt));
      }
      if(film.every(n=>n.top>=floor-.2)){
        filmSettled=true;
        for(let i=0;i<film.length;i+=2){
          const x=shape.left+shape.width*i/(film.length-1);
          goo.push({x,y:floor-7,r:8+(i%5)*1.2,vx:(i-film.length/2)*2.4,vy:0,sx:1.5,sy:.62,active:true,delay:0});
        }
        finishReveal();
      }
    }
    for(const p of drops){
      if(!p.active)continue;
      // Impact dissipation models adhesion to glass; small drops hold longer.
      if(splatAge<.26){p.vx*=Math.exp(-dt*8.4);p.vy*=Math.exp(-dt*8.4);p.vy+=35*dt;}
      else{
        p.vx*=Math.exp(-dt*6.3);
        if(splatAge>p.release)p.vy+=(235*p.adhesion)*dt;
        const drag=Math.exp(-dt*(splatAge>p.release?1.7:10));p.vy*=drag;
      }
      p.x+=p.vx*dt;p.y+=p.vy*dt;
      const stretch=clamp(Math.abs(p.vy)/200,0,1);p.sx=1-.28*stretch;p.sy=1+.67*stretch;
      if(p.x<9){p.x=9;p.vx=0}
      if(p.x>width-9){p.x=width-9;p.vx=0}
      if(p.y<15){p.y=15;p.vy=0}
      if(p.y>=floor-p.r*.55){
        p.active=false;
        goo.push({x:p.x,y:floor-p.r*.55,r:p.r,vx:p.vx*.2,vy:0,sx:1.5,sy:.6,active:true,delay:0});
      }
    }
  }
  const TAU=Math.PI*2;
  function drawSplat(){
    washCtx.clearRect(0,0,width,height);
    if(!launched||reduce||!shape)return;
    const ctx=washCtx,{cx,cy}=shape;
    if(!impacted){
      if(launchOrigin&&elapsed>.10){
        // Hot droplets trail the accelerating lamp. A single brief glow;
        // no fast flashing, and nothing can intercept a pointer event.
        for(const m of thrustMotes){
          const age=elapsed-m.delay;
          if(age<=0||age>.35)continue;
          const alpha=clamp(1-age/.35,0,1);
          const x=launchOrigin.x+m.a*(10+age*115);
          const y=launchOrigin.y+(age*m.speed)-Math.pow(Math.max(0,m.delay-.15),2)*height*3.3;
          const r=m.r*(1-age*.9);
          ctx.save();ctx.globalAlpha=alpha*.65;ctx.shadowColor='#8cff2b';ctx.shadowBlur=11;
          ctx.strokeStyle='#9ff843';ctx.lineWidth=r;ctx.lineCap='round';
          ctx.beginPath();ctx.moveTo(x,y-r);ctx.lineTo(x+m.a*age*17,y+6+age*31);ctx.stroke();ctx.restore();
        }
      }
      if(elapsed>.22){
        // A glob of wax barrels toward the viewer as the lamp takes off.
        // Perspective scaling turns the little bead into the screen impact.
        const q=clamp((elapsed-.22)/(IMPACT_TIME-.22),0,1);
        const r=8+Math.min(shape.width,shape.height)*.14*q*q*q;
        const x=width/2+(cx-width/2)*q,y=height*.38+(cy-height*.38)*q;
        const g=ctx.createRadialGradient(x-r*.28,y-r*.35,1,x,y,r);
        g.addColorStop(0,'#efffc8');g.addColorStop(.22,'#caff76');
        g.addColorStop(.58,'#8bec28');g.addColorStop(1,'#349311');
        ctx.save();ctx.shadowColor='#8fff38';ctx.shadowBlur=23;
        ctx.fillStyle=g;ctx.beginPath();ctx.ellipse(x,y,r,r*(.86+.14*q),-.16,0,TAU);ctx.fill();ctx.restore();
      }
      return;
    }
    if(filmSettled)return;
    const expansion=clamp(1-Math.exp(-12*splatAge)*Math.cos(18*splatAge),.045,1.12);
    const path=outline.map(point=>{
      const q=clamp((point.x-shape.left)/shape.width,0,1)*(film.length-1);
      const i=Math.floor(q),a=film[i],b=film[Math.min(film.length-1,i+1)],t=q-i;
      const y0=a.top+(b.top-a.top)*t,y1=a.bottom+(b.bottom-a.bottom)*t;
      const y=splatAge<.34?point.y:y0+(y1-y0)*point.rel;
      return {x:cx+(point.x-cx)*expansion,y:cy+(y-cy)*Math.min(1,expansion)};
    });
    const yt=Math.min(...path.map(p=>p.y)),yb=Math.max(...path.map(p=>p.y)),h=yb-yt;
    if(h<1)return;
    // A short, soft flash follows the impact — just one pulse, no strobe.
    if(splatAge<.30){
      const t=splatAge/.30,alpha=(1-t)*(1-t)*.18;
      const flash=ctx.createRadialGradient(cx,cy,0,cx,cy,Math.max(width,height)*.62);
      flash.addColorStop(0,'rgba(176,255,85,'+alpha+')');
      flash.addColorStop(1,'rgba(176,255,85,0)');
      ctx.fillStyle=flash;ctx.fillRect(0,0,width,height);
    }
    ctx.save();
    ctx.beginPath();
    const start=path[0],end=path[path.length-1];
    ctx.moveTo((start.x+end.x)/2,(start.y+end.y)/2);
    for(let i=0;i<path.length;i++){
      const a=path[i],b=path[(i+1)%path.length];
      ctx.quadraticCurveTo(a.x,a.y,(a.x+b.x)/2,(a.y+b.y)/2);
    }
    ctx.closePath();
    // Multiple optical layers: a dense wax body, translucent light-catching
    // edge and thin wet highlights. All are clipped to the actual fluid shape.
    const g=ctx.createLinearGradient(cx-shape.width*.25,yt,cx+shape.width*.30,yb);
    g.addColorStop(0,'#e6ff9a');g.addColorStop(.12,'#b5ff4b');
    g.addColorStop(.34,'#8fe91d');g.addColorStop(.60,'#61ce0a');
    g.addColorStop(.82,'#349d08');g.addColorStop(1,'#a1f944');
    ctx.shadowColor='#73ff2f';ctx.shadowBlur=24;ctx.fillStyle=g;ctx.fill();
    ctx.shadowBlur=0;
    ctx.save();ctx.clip();
    // A broad dark internal rim followed by a narrow specular meniscus.
    ctx.lineJoin='round';
    ctx.lineWidth=29;ctx.strokeStyle='rgba(24,77,3,.15)';ctx.stroke();
    ctx.lineWidth=19;ctx.strokeStyle='rgba(28,86,3,.17)';ctx.stroke();
    ctx.lineWidth=11;ctx.strokeStyle='rgba(208,255,135,.24)';ctx.stroke();
    ctx.lineWidth=5;ctx.strokeStyle='rgba(219,255,171,.42)';ctx.stroke();
    ctx.lineWidth=2;ctx.strokeStyle='rgba(248,255,208,.32)';ctx.stroke();
    const highlight=ctx.createRadialGradient(cx-shape.width*.18,yt+h*.16,0,cx-shape.width*.18,yt+h*.16,Math.max(45,shape.width*.57));
    highlight.addColorStop(0,'rgba(240,255,194,.55)');
    highlight.addColorStop(.38,'rgba(218,255,171,.15)');
    highlight.addColorStop(1,'rgba(175,255,118,0)');
    ctx.fillStyle=highlight;ctx.fillRect(0,0,width,height);
    const thickness=ctx.createRadialGradient(cx+shape.width*.19,yb-h*.20,0,cx+shape.width*.19,yb-h*.20,Math.max(30,shape.width*.43));
    thickness.addColorStop(0,'rgba(17,73,4,.28)');thickness.addColorStop(1,'rgba(17,73,4,0)');
    ctx.fillStyle=thickness;ctx.fillRect(0,0,width,height);
    // Broad warped softbox reflections suggest a wet lens rather than paint.
    const box=ctx.createLinearGradient(cx-shape.width*.38,yt+h*.22,cx+shape.width*.05,yt+h*.57);
    box.addColorStop(0,'rgba(255,255,223,0)');
    box.addColorStop(.37,'rgba(247,255,216,0)');
    box.addColorStop(.44,'rgba(249,255,226,.14)');
    box.addColorStop(.50,'rgba(242,255,222,.24)');
    box.addColorStop(.57,'rgba(230,255,199,.07)');
    box.addColorStop(.72,'rgba(242,255,213,0)');
    box.addColorStop(1,'rgba(255,255,223,0)');
    ctx.fillStyle=box;ctx.fillRect(0,0,width,height);
    // Gravity stretches separate glossy streams inside the viscous film.
    if(splatAge>.35){
      const drain=clamp((splatAge-.35)/.8,0,1);
      for(let i=3;i<film.length-3;i+=5){
        const n=film[i],x=shape.left+shape.width*i/(film.length-1);
        const len=n.bottom-n.top;
        if(len<14)continue;
        const strip=ctx.createLinearGradient(x,n.top,x,n.bottom);
        strip.addColorStop(0,'rgba(229,255,190,0)');
        strip.addColorStop(.24,'rgba(229,255,190,'+(.10*drain)+')');
        strip.addColorStop(.82,'rgba(229,255,190,'+(.19*drain)+')');
        strip.addColorStop(1,'rgba(229,255,190,0)');
        ctx.lineCap='round';ctx.lineWidth=1.4+(i%3)*.9;
        ctx.strokeStyle=strip;ctx.beginPath();
        ctx.moveTo(x-2,n.top);ctx.bezierCurveTo(x+5,n.top+len*.34,x-4,n.top+len*.69,x,n.bottom);ctx.stroke();
      }
    }
    ctx.restore();
    // Directional rim light follows the irregular lobes, never a uniform
    // white cartoon outline.
    const rims=[[],[],[],[]];
    for(let i=0;i<path.length;i++){
      const a=path[i],b=path[(i+1)%path.length],dx=b.x-a.x,dy=b.y-a.y;
      const l=Math.hypot(dx,dy)||1;
      const lit=clamp((dy*.58-dx*.82)/l,0,1);
      if(lit>=.11)rims[Math.min(3,Math.floor(lit*4))].push([a,b]);
    }
    for(let i=0;i<rims.length;i++){
      const lit=(i+.5)/4;ctx.beginPath();
      for(const [a,b] of rims[i]){ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y)}
      ctx.lineWidth=1.25+lit*1.25;ctx.lineCap='round';
      ctx.strokeStyle='rgba(238,255,205,'+(.12+.61*lit)+')';ctx.stroke();
    }
    ctx.restore();
  }
  let slowFrames=0;
  function paintLamp(time,power=1){
    if(!lampRenderer.draw(wax,time,power))waxSurface.draw(wax);
  }
  function frame(ms){
    if(!last)last=ms;
    const raw=(ms-last)/1000,dt=clamp(raw,.001,.060);last=ms;
    const render=ms-lastDraw>=30;
    if(render)lastDraw=ms;
    if(!launched){
      if(raw>.060)slowFrames++;else slowFrames=Math.max(0,slowFrames-1);
      if(slowFrames>14){lampRenderer.lowerQuality();slowFrames=0}
      if(!reduce)waxStep(dt,ms/1000);
      if(render)paintLamp(ms/1000);
    }else if(!reduce&&!fullyRevealed){
      // Guard with a real-time deadline even on a slow or briefly stalled GPU.
      if(ms-launchTime>=MAX_REVEAL_MS){finishReveal();return}
      elapsed+=dt;
      if(elapsed<.77&&render)paintLamp(ms/1000,clamp(1-elapsed*3.0,.12,1));
      const count=Math.ceil(dt/.016);
      for(let i=0;i<count&&!fullyRevealed;i++){gooStep(dt/count,elapsed);splatStep(dt/count,elapsed);}
      if(fullyRevealed)return;
      updateReveal();
      if(fullyRevealed)return;
      if(render){gooSurface.draw(goo);splatSurface.draw(drops);drawSplat()}
    }
    if(!reduce&&!fullyRevealed)raf=requestAnimationFrame(frame);
  }
  function launch(event){
    if(launched)return;
    keyboardLaunch=event?.detail===0;
    launched=true;elapsed=0;last=0;lastDraw=0;fullyRevealed=false;
    launchTime=performance.now();
    const rect=lamp.getBoundingClientRect(), sceneRect=scene.getBoundingClientRect();
    launchOrigin={x:rect.left-sceneRect.left+rect.width/2,y:rect.bottom-sceneRect.top-17};
    scene.classList.add('launched');lamp.disabled=true;skip.hidden=false;
    seedGoo(reduce);
    form.hidden=false;form.style.clipPath='polygon(0 0,100% 0,100% 0,0 0)';
    form.setAttribute('aria-hidden','true');formFields().forEach(el=>{el.disabled=true});
    seedFilm();
    // The form can never wait indefinitely for the animation.
    if(reduce||document.hidden){finishReveal()}
    else{clearTimeout(revealTimer);revealTimer=setTimeout(finishReveal,MAX_REVEAL_MS)}
  }
  function resetScene(){
    cancelAnimationFrame(raf);clearTimeout(revealTimer);
    launched=false;elapsed=0;last=0;lastDraw=0;film=[];drops=[];outline=[];shape=null;splatAge=0;formBox=null;fullyRevealed=false;filmSettled=false;impacted=false;scene.classList.remove('launched','ready');launchOrigin=null;thrustMotes=[];
    lamp.disabled=false;form.hidden=true;form.reset();note.textContent='';reset.hidden=true;skip.hidden=true;note.dataset.error='false';
    goo=[];gooSurface.clear();splatSurface.clear();washCtx.clearRect(0,0,width,height);seedWax();paintLamp(0);
    lamp.focus({preventScroll:true});
    if(!reduce)raf=requestAnimationFrame(frame);
  }
  lamp.addEventListener('click',launch);
  reset.addEventListener('click',resetScene);
  skip.addEventListener('click',event=>{if(!launched)return;keyboardLaunch=event.detail===0;finishReveal()});
  let submitting=false;
  form.addEventListener('submit',async e=>{
    e.preventDefault();
    if(submitting||!fullyRevealed||!form.reportValidity())return;
    submitting=true;reset.disabled=true;
    const username=form.elements.username.value.trim();
    const password=form.elements.password.value;
    const submitButton=form.querySelector('.signin');
    submitButton.disabled=true;submitButton.textContent='Signing in…';
    note.textContent='';note.dataset.error='false';
    try{
      const res=await fetch('/api/login',{
        method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json'},
        credentials:'same-origin',cache:'no-store',redirect:'error',
        body:JSON.stringify({username,password})
      });
      if(res.status===429)throw new Error('Too many attempts. Please wait a minute and retry.');
      if(res.status===401)throw new Error('Incorrect username or password.');
      if(!res.ok)throw new Error('Sign-in service is unavailable. Please try again.');
      const data=await res.json();
      if(data.ok!==true)throw new Error('Sign-in was not confirmed by the server.');
      form.reset();window.location.replace('/');
    }catch(err){
      note.dataset.error='true';note.textContent=err.message==='Failed to fetch'?'Unable to connect to sign-in service.':err.message;
      form.elements.password.value='';form.elements.password.focus();
    }finally{
      submitting=false;reset.disabled=false;submitButton.disabled=false;submitButton.textContent='Sign in →';
    }
  });
  seedWax();paintLamp(0);
  if(!reduce)raf=requestAnimationFrame(frame);
  // Stop when the page is hidden; restart from a clean timebase when visible.
  document.addEventListener('visibilitychange',()=>{
    cancelAnimationFrame(raf);last=0;
    if(!document.hidden&&launched&&!fullyRevealed&&performance.now()-launchTime>=MAX_REVEAL_MS)finishReveal();
    if(!document.hidden&&!reduce&&!fullyRevealed)raf=requestAnimationFrame(frame);
  });
})();

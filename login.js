
(() => {
  const root=document.getElementById('dbv-login');
  const scene=root.querySelector('.scene');
  const lamp=root.querySelector('.lamp-button');
  const reset=root.querySelector('.reset');
  const form=root.querySelector('.form');
  const note=root.querySelector('.note');
  const hint=root.querySelector('.hint');
  const waxCanvas=root.querySelector('.wax-canvas');
  const gooCanvas=root.querySelector('.goo');
  const washCanvas=root.querySelector('.wash');
  const splatCanvas=root.querySelector('.splat-drops');
  const washCtx=washCanvas.getContext('2d');
  const dpr=Math.min(2,Math.max(1.35,window.devicePixelRatio||1));
  const reduce=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));

  // Scalar field: nearby blobs join into a continuous soft liquid surface.
  class LiquidSurface {
    constructor(canvas,w,h,scale){
      this.canvas=canvas;this.ctx=canvas.getContext('2d');
      this.scale=scale;this.resize(w,h);
    }
    resize(w,h){
      this.w=w;this.h=h;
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
        const edge=clamp((f-.25)/.4,0,1),center=clamp((f-.53)/1.5,0,1);
        const gx=F[y*W+Math.min(W-1,x+1)]-F[y*W+Math.max(0,x-1)];
        const gy=F[Math.min(H-1,y+1)*W+x]-F[Math.max(0,y-1)*W+x];
        const shine=clamp(center+(gx+gy)*1.25,0,1);
        const spec=Math.pow(clamp((gx+gy)*3.2,0,1),2)*.44;
        B[j]=Math.round(clamp(53+shine*144+spec*90,0,255));
        B[j+1]=Math.round(clamp(182+edge*69+spec*18,0,255));
        B[j+2]=Math.round(clamp(10+shine*105+spec*110,0,255));
        B[j+3]=Math.round(clamp((f-.25)/.19,0,1)*255);
      }
      this.ctx.putImageData(this.pixels,0,0,minX,minY,maxX-minX+1,maxY-minY+1);
    }
    clear(){this.ctx.clearRect(0,0,this.canvas.width,this.canvas.height)}
  }

  // Positive temperature increases buoyancy. Hot wax rises and cool wax sinks.
  const glassW=100,glassH=156;
  const waxSurface=new LiquidSurface(waxCanvas,glassW,glassH,2.8);
  let wax=[];
  function seedWax(){
    wax=[
      {x:38,y:142,r:13,vx:1,vy:-5,t:1},
      {x:62,y:145,r:16,vx:-2,vy:-6,t:1},
      {x:48,y:126,r:13,vx:5,vy:-15,t:.95},
      {x:47,y:83,r:10,vx:-4,vy:-18,t:.83},
      {x:55,y:46,r:8,vx:3,vy:-13,t:.66},
      {x:49,y:22,r:7,vx:2,vy:9,t:.14},
      {x:67,y:113,r:8,vx:-5,vy:9,t:.14},
      {x:33,y:103,r:7,vx:3,vy:14,t:.12}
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
      p.sx=1;p.sy=1;
    }
  }

  let width=scene.clientWidth||360,height=scene.clientHeight||535;
  const gooSurface=new LiquidSurface(gooCanvas,width,height,Math.min(1.65,dpr));
  let goo=[],launched=false,elapsed=0,last=0,raf=0,lastDraw=0;
  const splatSurface=new LiquidSurface(splatCanvas,width,height,Math.min(1.65,dpr));
  let film=[],drops=[],outline=[],shape=null,splatAge=0,formBox=null,fullyRevealed=false,filmSettled=false,impacted=false;
  let randomState=1;
  function nextRandom(){randomState=(Math.imul(1664525,randomState)+1013904223)>>>0;return randomState/4294967296}
  const between=(a,b)=>a+(b-a)*nextRandom();
  const IMPACT_TIME=.40;
  const formFields=()=>Array.from(form.querySelectorAll('input,button'));
  function resizeWave(){
    washCanvas.width=Math.round(width*dpr);washCanvas.height=Math.round(height*dpr);
    washCtx.setTransform(dpr,0,0,dpr,0,0);
    if(launched&&!form.hidden)measureForm();
  }
  function resize(){
    const old=width;
    width=scene.clientWidth||360;height=scene.clientHeight||535;
    if(old&&old!==width)for(const p of [...goo,...drops])p.x=width/2+(p.x-old/2)*(width/old);
    gooSurface.resize(width,height);splatSurface.resize(width,height);resizeWave();
    if(launched){gooSurface.draw(goo);splatSurface.draw(drops);updateReveal();drawSplat();}
  }
  resizeWave();
  if(typeof ResizeObserver==='function')new ResizeObserver(resize).observe(scene);
  // Fixed-size particles, gravity, pressure, cohesion, viscosity and floor collision.
  function seedGoo(still=false){
    goo=[];const floor=height-34,center=width/2;
    const n=52,spread=Math.min(width*.39,155);
    for(let i=0;i<n;i++){
      const angle=i*2.3999632297;
      const r=7.3+(i%5)*1.25;
      if(still){
        const u=(i/(n-1)*2-1),row=i%4;
        goo.push({x:center+u*spread+(row-1.5)*3,y:floor-r*.54-row*3,r,vx:0,vy:0,sx:1.43,sy:.62,active:true,delay:0});
      }else{
        goo.push({x:center+Math.cos(angle)*13,y:height/2+94.5+Math.sin(angle)*8,r,
          vx:Math.cos(angle)*(52+(i%11)*17),vy:10+Math.sin(angle)*42,sx:1,sy:1,active:false,delay:.13+(i%18)*.012});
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
          if(Math.abs(dx)>43||Math.abs(dy)>43)continue;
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
    const TAU=Math.PI*2,n=9+Math.floor(between(0,5));
    const weights=Array.from({length:n},()=>between(.48,1.6)),sum=weights.reduce((a,b)=>a+b,0);
    const gaps=weights.map(w=>w/sum*TAU),phase=between(0,TAU);
    const corePhase=between(0,TAU),corePhase2=between(0,TAU);
    const core=(a)=>.70+.11*Math.sin(a*2+corePhase)+.08*Math.sin(a*3+corePhase2)+.045*Math.cos(a*5+corePhase);
    const polar=(a,r)=>({x:Math.cos(a)*r,y:Math.sin(a)*r});
    const add=(a,b,k=1)=>({x:a.x+b.x*k,y:a.y+b.y*k});
    const lerp=(a,b,t)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
    const points=[],arms=[];
    let a=phase;
    for(let i=0;i<n;i++){
      const prev=gaps[(i+n-1)%n],next=gaps[i],half=Math.min(prev,next)*between(.27,.40);
      const tilt=between(-half*.42,half*.42);
      const kind=nextRandom();
      const length=Math.max(core(a)+.12,kind>.65?between(1.13,1.48):kind>.25?between(.94,1.16):between(.77,.96));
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
    const w=Math.min(width-24,formBox.width+38),h=Math.min(315,formBox.height*1.04);
    const left=clamp(width/2-w/2+between(-8,8),8,width-w-8);
    const top=Math.max(26,formBox.top-54+between(-6,10));
    shape={left,width:w,top,height:h,cx:left+w/2,cy:top+h/2};
    outline=points.map(q=>({x:left+(q.x-minX)/(maxX-minX)*w,y:top+(q.y-minY)/(maxY-minY)*h}));
    // Measure the outline's upper/lower liquid envelope in vertical columns.
    // Deforming these columns keeps the original irregular contour during drainage.
    film=[];
    const columns=48;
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
      film.push({top:t,bottom:b,baseTop:t,baseBottom:b,topV:0,bottomV:0,adhesion:between(.48,1.1),settled:false});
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
  }
  function impact(){
    if(impacted)return;impacted=true;
    const cx=shape.cx,cy=shape.cy;
    // Detached, differently sized drops use random directions, adhesion and speed.
    // Fast satellites break away from the main shape; slower beads merge into it.
    for(let i=0;i<39;i++){
      const theta=between(0,Math.PI*2),satellite=i<14;
      const speed=satellite?between(1130,1710):between(390,1030);
      const r=satellite?between(3.2,8.8):between(5,12);
      drops.push({x:cx+Math.cos(theta)*6,y:cy+Math.sin(theta)*6,r,
        vx:Math.cos(theta)*speed,vy:Math.sin(theta)*speed,release:between(.34,1.25),
        sx:1,sy:1,active:true,adhesion:between(.54,.97)});
    }
  }
  function filmAt(t){
    const f=clamp(t,0,1)*(film.length-1),i=Math.floor(f),a=film[i],b=film[Math.min(film.length-1,i+1)];
    return a.top+(b.top-a.top)*(f-i);
  }
  function finishReveal(){
    if(fullyRevealed)return;
    fullyRevealed=true;form.style.clipPath='none';form.removeAttribute('aria-hidden');
    formFields().forEach(el=>{el.disabled=false});reset.hidden=false;
  }
  function updateReveal(){
    if(!formBox||!film.length||fullyRevealed)return;
    const {width:w,height:h,top}=formBox;
    if(splatAge<.59){form.style.clipPath='polygon(0 0,100% 0,100% 0,0 0)';return}
    const v=['0px 0px',w+'px 0px'];let min=Infinity;
    for(let i=28;i>=0;i--){
      const t=i/28,filmPosition=(formBox.left+t*w-shape.left)/shape.width,edge=clamp(filmAt(filmPosition)-top-3,0,h);
      v.push((w*t).toFixed(1)+'px '+edge.toFixed(1)+'px');min=Math.min(min,edge);
    }
    form.style.clipPath='polygon('+v.join(',')+')';if(min>=h-.5)finishReveal();
  }
  function splatStep(dt,time){
    if(time<IMPACT_TIME)return;
    impact();splatAge+=dt;
    const floor=height-34;
    // The film first sticks to the screen, then gravity pulls its irregular edge down.
    if(!filmSettled&&splatAge>.50){
      const tops=film.map(n=>n.top),bottoms=film.map(n=>n.bottom);
      for(let i=0;i<film.length;i++){
        const n=film[i],j=Math.max(0,i-1),k=Math.min(film.length-1,i+1);
        const aTop=95+n.adhesion*120+((tops[j]+tops[k])*.5-n.top)*18;
        const aBottom=235+n.adhesion*130+((bottoms[j]+bottoms[k])*.5-n.bottom)*9;
        n.topV=(n.topV+aTop*dt)*Math.exp(-dt*.70);
        n.bottomV=(n.bottomV+aBottom*dt)*Math.exp(-dt*.58);
        n.top=Math.min(floor,n.top+n.topV*dt);
        n.bottom=Math.min(floor+2,Math.max(n.top+3,n.bottom+n.bottomV*dt));
      }
      if(film.every(n=>n.top>=floor-.2)){
        filmSettled=true;
        for(let i=0;i<film.length;i+=2){
          const x=shape.left+shape.width*i/(film.length-1);
          goo.push({x,y:floor-7,r:10,vx:(i-16)*3,vy:0,sx:1.5,sy:.62,active:true,delay:0});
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
  function curvedEdge(ctx,arr,reverse=false){
    const points=reverse?arr.slice().reverse():arr;
    for(let i=0;i<points.length-1;i++){
      const a=points[i],b=points[i+1];
      ctx.quadraticCurveTo(a.x,a.y,(a.x+b.x)/2,(a.y+b.y)/2);
    }
    ctx.lineTo(points[points.length-1].x,points[points.length-1].y);
  }
  function drawSplat(){
    washCtx.clearRect(0,0,width,height);
    if(!launched||reduce||!shape)return;
    const {cx,cy}=shape;
    if(!impacted){
      if(elapsed>.15){
        const q=clamp((elapsed-.15)/(IMPACT_TIME-.15),0,1),r=4+25*q*q;
        const y=97+q*(cy-97);
        const g=washCtx.createRadialGradient(cx-r*.28,y-r*.3,2,cx,y,r);
        g.addColorStop(0,'#dcff9e');g.addColorStop(.42,'#a4ff38');g.addColorStop(1,'#42b917');
        washCtx.save();washCtx.shadowColor='#91ff3f';washCtx.shadowBlur=20;washCtx.fillStyle=g;washCtx.beginPath();washCtx.arc(cx,y,r,0,Math.PI*2);washCtx.fill();washCtx.restore();
      }
      return;
    }
    if(filmSettled)return;
    // Expand quickly with spring-like impact, then stretch the same outline with gravity.
    const expansion=clamp(1-Math.exp(-11*splatAge)*Math.cos(15*splatAge),.035,1.10);
    const path=outline.map(point=>{
      const q=clamp((point.x-shape.left)/shape.width,0,1)*(film.length-1);
      const i=Math.floor(q),a=film[i],b=film[Math.min(film.length-1,i+1)],t=q-i;
      const y0=a.top+(b.top-a.top)*t,y1=a.bottom+(b.bottom-a.bottom)*t;
      const y=splatAge<.50?point.y:y0+(y1-y0)*point.rel;
      return {x:cx+(point.x-cx)*expansion,y:cy+(y-cy)*Math.min(1,expansion)};
    });
    const yt=Math.min(...path.map(p=>p.y)),yb=Math.max(...path.map(p=>p.y));
    if(yb-yt<1)return;
    const gradient=washCtx.createLinearGradient(cx-38,yt,cx+27,Math.max(yt+1,yb));
    gradient.addColorStop(0,'rgba(176,255,103,.98)');gradient.addColorStop(.16,'rgba(125,250,42,.98)');
    gradient.addColorStop(.54,'rgba(58,181,18,.97)');gradient.addColorStop(.84,'rgba(92,225,29,.97)');
    gradient.addColorStop(1,'rgba(180,255,101,.99)');
    washCtx.save();
    washCtx.beginPath();washCtx.moveTo(path[0].x,path[0].y);
    for(let i=1;i<path.length;i++)washCtx.lineTo(path[i].x,path[i].y);
    washCtx.closePath();
    washCtx.shadowColor='#85ff3c';washCtx.shadowBlur=17;washCtx.fillStyle=gradient;washCtx.fill();
    washCtx.shadowBlur=0;washCtx.strokeStyle='rgba(211,255,170,.52)';washCtx.lineWidth=1.25;washCtx.stroke();
    // Subtle glossy highlight over the organic silhouette. Clip to the splat itself.
    washCtx.clip();
    const glow=washCtx.createRadialGradient(cx-38,yt+35,1,cx-38,yt+35,Math.max(30,(yb-yt)*.62));
    glow.addColorStop(0,'rgba(230,255,195,.30)');glow.addColorStop(.3,'rgba(191,255,116,.13)');glow.addColorStop(1,'rgba(191,255,116,0)');
    washCtx.fillStyle=glow;washCtx.fillRect(0,0,width,height);
    washCtx.restore();
  }
  function frame(ms){
    if(!last)last=ms;
    const dt=clamp((ms-last)/1000,.001,.035);last=ms;
    const render=ms-lastDraw>=24;
    if(render)lastDraw=ms;
    if(!launched){
      if(!reduce)waxStep(dt,ms/1000);
      if(render)waxSurface.draw(wax);
    }else if(!reduce&&elapsed<8){
      elapsed+=dt;
      gooStep(dt/2,elapsed);gooStep(dt/2,elapsed);
      splatStep(dt/2,elapsed);splatStep(dt/2,elapsed);updateReveal();
      if(render){gooSurface.draw(goo);splatSurface.draw(drops);drawSplat()}
    }
    if(!reduce&&(!launched||elapsed<8))raf=requestAnimationFrame(frame);
  }
  function launch(){
    if(launched)return;
    launched=true;elapsed=0;last=0;lastDraw=0;fullyRevealed=false;
    scene.classList.add('launched');lamp.disabled=true;hint.textContent='';
    waxSurface.clear();seedGoo(reduce);
    form.hidden=false;form.style.clipPath='polygon(0 0,100% 0,100% 0,0 0)';
    form.setAttribute('aria-hidden','true');formFields().forEach(el=>{el.disabled=true});
    seedFilm();
    if(reduce){gooSurface.draw(goo);finishReveal()}
  }
  function resetScene(){
    cancelAnimationFrame(raf);
    launched=false;elapsed=0;last=0;lastDraw=0;film=[];drops=[];outline=[];shape=null;splatAge=0;formBox=null;fullyRevealed=false;filmSettled=false;impacted=false;scene.classList.remove('launched');
    lamp.disabled=false;form.hidden=true;form.reset();note.textContent='';reset.hidden=true;hint.textContent='Tap the lamp to switch it off.';
    goo=[];gooSurface.clear();splatSurface.clear();washCtx.clearRect(0,0,width,height);seedWax();waxSurface.draw(wax);
    lamp.focus({preventScroll:true});
    if(!reduce)raf=requestAnimationFrame(frame);
  }
  lamp.addEventListener('click',launch);
  reset.addEventListener('click',resetScene);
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
      submitting=false;reset.disabled=false;submitButton.disabled=false;submitButton.textContent='Sign in';
    }
  });
  seedWax();waxSurface.draw(wax);
  if(!reduce)raf=requestAnimationFrame(frame);
  // Stop when the page is hidden; restart from a clean timebase when visible.
  document.addEventListener('visibilitychange',()=>{
    cancelAnimationFrame(raf);last=0;
    if(!document.hidden&&!reduce&&(!launched||elapsed<8))raf=requestAnimationFrame(frame);
  });
})();

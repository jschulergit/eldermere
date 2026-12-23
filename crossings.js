// Local Z is the route axis. The same curve is used by the abutments,
// roadway, guardrails, support frames and the low-altitude flight limit.
export function bridgeHeight({length,y0,y1,rise},z){
  const t=Math.max(0,Math.min(1,z/length+.5));
  return y0+(y1-y0)*t+4*rise*t*(1-t);
}

export function crossing(kit,bridge){
  const {face,box,beam,round,detail,light}=kit;
  const {length,style,seed=0}=bridge;
  const {sin,cos,PI}=Math,sides=[-1,1];
  const timber=style==='wood',height=z=>bridgeHeight(bridge,z);
  const bays=Math.max(1,Math.round(length/(timber?11.6:16.8)));
  const span=length/bays,station=i=>i*span-length*.5;
  const block=0xd0c5ae,base=0x958978,cap=0xece0c2;
  const oak=0x885634,dark=0x462d24,iron=0x363538,brass=0xde9844;
  const palette=[0x9f2841,0x22597c,0x247061,0xa44125,0x584985];
  const color=palette[Math.abs(seed|0)%palette.length];
  const facing=timber?'wood':'stone',foot=-14;

  // Trace an asymmetric section from the outer edge up and over to
  // the inner wall. The texture follows the span without resetting.
  function profile(a,b,shape,s,material){
    let distance=0;
    for(let i=1;i<shape.length;i++){
      const [x,y]=shape[i-1],[u,v,tint]=shape[i];
      const w=Math.hypot(x-u,y-v),A=height(a),B=height(b);
      const p=[s*x,A+y,a],q=[s*x,B+y,b],r=[s*u,B+v,b],t=[s*u,A+v,a];
      const uv=material==='wood'?[[distance,a],[distance,b],[distance+w,b],[distance+w,a]]:
        [[a,distance],[b,distance],[b,distance+w],[a,distance+w]];
      if(s<0)face(material,tint,p,q,r,t,uv);
      else face(material,tint,t,r,q,p,uv.reverse());
      distance+=w;
    }
  }
  // Adjacent strips share their end rings. This keeps every joint closed
  // even on the steeper approaches and avoids redundant interior faces.
  function stringer(a,b,s,x,y,w,h,tint){
    const r=x+w*.5,l=x-w*.5,bottom=y-h*.5,top=y+h*.5;
    profile(a,b,[[r,bottom],[r,top,tint],[l,top,tint],[l,bottom,tint],[r,bottom,tint]],s,'wood');
  }
  function surface(kind,tint,x0,x1,a,b,ya,yb,uv,shades){
    face(kind,tint,[x0,ya,a],[x0,yb,b],[x1,yb,b],[x1,ya,a],uv,shades);
  }

  // The crown height of each arch follows the sloping deck. Splaying
  // the face blocks outward leaves a recessed, continuous barrel vault.
  function arch(a,b){
    const center=.5*(a+b),r=.5*(b-a)-.92,n=detail?17:9;
    function point(i,extra=0){
      const t=PI*i/n,z=center-(r+extra)*cos(t);
      return [z,.44+(height(z)-1.43+extra)*sin(t)];
    }
    const pierStone=[0xffefd0,0xd4c7aa,0xe8deca,0xd9c8aa,0xeadfc5];
    // Crop individual blocks from the 3.38 m stone atlas, so the mortar
    // joints of the wall never run across the keystone or its neighbours.
    const cuts=[[1.22,1.61,2.49,2.15],[.54,1.16,1.48,1.49],[.92,.51,2.44,.82]];
    let vault=0;
    for(let i=0;i<n;i++){
      const [z,h]=point(i),[w,k]=point(i+1);
      const A=height(z)-.1,B=height(w)-.1;
      const chord=Math.hypot(w-z,k-h);
      for(const s of sides){
        const x=s*3.43;
        const side=(tint,coords,shades,uv=coords.map(([x,y,z])=>[z,y]))=>{
          if(s<0){coords.reverse();shades.reverse();uv.reverse();}
          face('stone',tint,...coords,uv,shades);
        };
        side(block,[[x,h,z],[x,A,z],[x,B,w],[x,k,w]],[.68,.91,.91,.68]);
        if(!detail)continue;
        const key=i===(n-1)/2,extra=key?.7:.49;
        const inset=t=>[z+(w-z)*t,h+(k-h)*t-.012];
        const L=inset(.014),R=inset(.986);
        const U=point(i+.014,extra),V=point(i+.986,extra);
        const at=([z,y],out)=>[x+s*out,y,z];
        const reach=key?.228:.126;
        const p=at(L,reach),q=at(U,reach),u=at(V,reach),v=at(R,reach);
        const [u0,v0,u1,v1]=cuts[key?0:i%3];
        side(key?cap:pierStone[(i*7+3)%5],[p,q,u,v],[.86,1,1,.86],
          [[u0,v0],[u0,v1],[u1,v1],[u1,v0]]);
        // Recessed mortar at the head joints and soffit.
        const l=at(L,-.016),r=at(R,-.016),a=at(U,-.016),b=at(V,-.016);
        const edge=(A,B,C,D)=>s>0?face('stone',base,A,B,C,D):face('stone',base,D,C,B,A);
        edge(l,a,q,p);edge(a,b,u,q);edge(b,r,v,u);edge(r,l,p,v);
      }
      face('stone',base,[-3.43,h,z],[3.43,h,z],[3.43,k,w],[-3.43,k,w],
           [[0,vault],[6.86,vault],[6.86,vault+chord],[0,vault+chord]],[.72,.72,.72,.72]);
      vault+=chord;
    }
  }

  function abutment(z){
    const y=height(z);
    box('stone',block,0,foot,z,6.86,y-foot-.37,1.84,.26,.88);
    for(const s of sides){
      // A triangular nose parts the current around each pier. The
      // lower courses project by a few inches and darken at the tide.
      const wedge=(h0,h1,w0,w1,p0,p1,tint)=>{
        const a=[s*3.37,h0,z-w0],b=[s*p0,h0,z],c=[s*3.37,h0,z+w0];
        const A=[s*3.37,h1,z-w1],B=[s*p1,h1,z],C=[s*3.37,h1,z+w1];
        const edge=(p,q,r,t)=>{
          const width=Math.hypot(p[0]-t[0],p[2]-t[2]);
          const uv=[[0,h0],[0,h1],[width,h1],[width,h0]];
          if(s>0)face('stone',tint,p,q,r,t,uv);
          else face('stone',tint,t,r,q,p,uv.reverse());
        };
        edge(a,A,B,b);edge(b,B,C,c);
        if(s>0)face('stone',tint,A,C,B);
        else face('stone',tint,B,C,A);
      };
      const shoulder=Math.max(.78,y*.56);
      if(detail){
        wedge(foot,.49,1.16,1.13,5.26,5.21,0x827a65);
        wedge(.48,.61,1.16,1.04,5.25,5.08,base);
        wedge(.6,shoulder,1.04,.97,5.08,4.91,block);
      }else wedge(foot,shoulder,1.14,.97,5.21,4.91,base);
      wedge(shoulder,shoulder+.52,.97,.59,4.91,4.05,cap);
      box('stone',block,s*3.57,shoulder,z,1.03,y-shoulder+1.18,1.31,.69,.94);
      box('stone',cap,s*3.59,y+1.15,z,1.17,.16,1.51);
      if(detail){
        box('stone',base,s*3.63,y-.53,z,.98,.16,1.47);
        box('stone',base,s*3.62,y+.99,z,1.12,.17,1.44);
        box('stone',block,s*3.62,y+1.31,z,.94,.104,1.29);
        for(const end of sides)box('stone',cap,s*4.09,y-.37,z+end*.46,.17,1.36,.176);
      }
    }
  }

  const masonry=detail?[
    [3.426,-.47],[3.563,-.24,base],[3.563,-.047,cap],[3.49,.021,block],
    [3.49,.784,block],[3.55,.812,base],[3.55,.866,base],[2.99,.866,base],
    [2.99,.812,base],[3.07,.784,base],[3.07,.146,block],[2.994,.146,base],[2.994,-.015,base]
  ]:[[3.424,-.47],[3.54,-.11,base],[3.54,.984,block],[3,.984,cap],[3,0,block]];
  function stoneRoad(a,b){
    const steps=detail?6:3;
    for(let j=0;j<steps;j++){
      const lo=a+(b-a)*j/steps,hi=a+(b-a)*(j+1)/steps;
      for(const s of sides)profile(lo,hi,masonry,s,'stone');
      const strips=detail?[-3.08,-2.36,2.36,3.08]:[-3.08,3.08];
      for(let k=1;k<strips.length;k++){
        const l=strips[k-1],r=strips[k];
        const u=l< -2.5&&detail?.5:1,v=r>2.5&&detail?.5:1;
        surface('paving',0xddc9ac,l,r,lo,hi,height(lo),height(hi),
          [[l,lo],[l,hi],[r,hi],[r,lo]],[u,u,v,v]);
      }
      if(!detail)continue;
      const n=Math.ceil((hi-lo)/1.55);
      for(let k=0;k<n;k++){
        const c=lo+(hi-lo)*k/n+.012,d=lo+(hi-lo)*(k+1)/n-.012;
        const tint=(j+k)%3===2?0xddd1b2:cap;
        const stone=[[3.576,.85],[3.576,.98,tint],[3.54,1.01,tint],[3.03,1.01,tint],[3,.98,tint],[3,.85,tint]];
        for(const s of sides)profile(c,d,stone,s,'stone');
      }
    }
  }

  function trestle(z){
    const y=height(z);
    // Timber bents carry the deck on paired piles and a continuous cap.
    for(const s of sides){
      const x=2.92*s;
      box('wood',0x775337,x,foot,z,.49,y-foot-.46,.52,.3,.84);
      if(!detail)continue;
      box('wood',dark,x,-2,z,.55,2.38,.59);
      box('solid',iron,x,.38,z,.53,.16,.56);
      box('solid',iron,x,y-1.22,z,.52,.19,.56);
      box('wood',oak,s*.94,foot,z,.37,y-foot-.62,.42,.32,.84);
      beam('wood',oak,[x,.28,z+s*.24],[-x,y-1.02,z+s*.24],.214);
      box('wood',dark,x,y-.58,z,.82,.28,.93);
    }
    box('wood',oak,0,y-1.02,z,8.28,.47,.58);
  }

  function timberRoad(a,b){
    const A=height(a),B=height(b),c=(a+b)*.5,H=height(c);
    const segments=detail?3:bridge.rise>.18*bays*bays?2:1;
    for(const s of sides){
      const x=s*2.94;
      const root=z=>[x,Math.max(.14,height(z)*.28),z];
      beam('wood',oak,root(a),[x,H-.58,c],.34);
      beam('wood',oak,root(b),[x,H-.58,c],.34);
      if(detail){
        beam('wood',dark,root(a),root(b),.23);
        beam('wood',oak,[x,(A+B)*.14,c],[x,H-.54,c],.205);
        box('wood',oak,x,H-.89,c,.47,.39,.52);
        box('solid',iron,x,H-.61,c,.48,.14,.55);
      }
    }
    for(let j=0;j<segments;j++){
      const lo=a+(b-a)*j/segments,hi=a+(b-a)*(j+1)/segments;
      const l=height(lo),h=height(hi);
      face('wood',dark,[-3.52,l-.21,lo],[3.52,l-.21,lo],[3.52,h-.21,hi],[-3.52,h-.21,hi]);
      if(!detail)surface('wood',0xb4895a,-3.52,3.52,lo,hi,l,h);
      for(const s of sides){
        const x=s*3.22;
        const rail=(y,size,depth=size,tint=oak)=>stringer(lo,hi,s,x*s,y,depth,size,tint);
        rail(-.265,.47,.61,dark);
        rail(1.09,.176,.252,0xab794e);
        if(detail){
          rail(.52,.147,.14);
          rail(.08,.19,.29);
          const swap=(j%2===0)===(s>0);
          beam('wood',oak,[x,l+(swap?.16:1.03),lo],[x,h+(swap?1.03:.16),hi],.102);
          if(j!==0){
            box('wood',oak,x,l-.21,lo,.261,1.48,.265);
            box('solid',iron,x,l+.896,lo,.28,.114,.282);
          }
          stringer(lo,hi,s,1.42,-.44,.36,.285,oak);
        }
      }
    }
    if(!detail)return;
    const n=Math.round((b-a)/.346);
    const planks=[0xa6764f,0xba895f,0xba8e62,0xaf7954,0xa97e5d,0xb6875d,0xbb8551];
    for(let i=0;i<n;i++){
      const lo=a+(b-a)*i/n,hi=a+(b-a)*(i+1)/n;
      const l=height(lo),h=height(hi),col=planks[(i*5+Math.floor(a+length))%7];
      // Bevel every joint without leaving an open crack through the deck.
      surface('wood',col,-3.54,3.54,lo,lo+.022,l-.016,l,null,[.41,1,1,.41]);
      const u=.23*(i%6),v=.47*(i%3);
      surface('wood',col,-3.54,3.54,lo+.022,hi,l,h-.016,[[u,v],[u+hi-lo,v],[u+hi-lo,v+7.08],[u,v+7.08]]);
      for(const s of sides){
        const x=3.54*s;
        const p=[x,l-.204,lo],q=[x,l,lo],r=[x,h,hi],v=[x,h-.204,hi];
        if(s>0)face('wood',col,p,q,r,v);else face('wood',col,v,r,q,p);
      }
    }
  }

  function sentinel(x,y,z){
    if(!detail){
      box(facing,base,x,y,z,.215,1.06,.215);
      box('glow',0xffcc69,x,y+1.04,z,.45,.55,.45);
      round('solid',iron,x,y+1.59,z,.44,.026,.48,4);
      return;
    }
    round(facing,timber?oak:base,x,y,z,.29,.19,.29,6);
    round('solid',iron,x,y+.29,z,.116,.085,.57,6,.8,1,false);
    round('gold',brass,x,y+.84,z,.136,.36,.23,6);
    round('glow',0xffcc69,x,y+1.05,z,.25,.267,.56,6,.8,1,false);
    round('solid',iron,x,y+1.61,z,.408,.076,.417,6,.8,1,false);
    round('gold',brass,x,y+2.02,z,.076,0,.21,6);
    for(let k=0;k<6;k++){
      const a=k*PI/3;
      const p=(t,r,h)=>[x+r*sin(t),y+h,z+r*cos(t)];
      face('solid',iron,p(a-.089,.258,1.056),p(a+.089,.258,1.056),p(a+.089,.278,1.62),p(a-.089,.278,1.62));
    }
    light?.(x,y+1.31,z,3.8,8.7,5.2);
  }

  // Merchants' colours hang outside the road's full width. A folded hem
  // and tapering tails remain legible from the opposite approach.
  function standard(s,z){
    const x=s*(timber?3.84:3.97),y=height(z);
    box('wood',dark,x,y+1.25,z,.127,3.53,.127);
    box('wood',oak,x+s*.68,y+4.52,z,1.79,.092,.094);
    if(detail){
      round('gold',brass,x,y+4.77,z,.125,0,.39,8);
      for(const h of [1.42,1.77,4.39])box('gold',brass,x,y+h,z,.153,.074,.15);
    }
    const count=detail?6:2;
    const point=(u,v)=>[x+s*(.19+1.21*u+.061*v*v),y+4.52-v*(1.76+.43*Math.abs(u*2-1)),z+.1*sin(11*u+v)-.14*v];
    const cuts=detail?[0,.12,.182,.46,.54,.865,.916,1]:[0,1];
    for(let i=0;i<count;i++){
      const a=i/count,b=(i+1)/count;
      for(let j=1;j<cuts.length;j++){
        const tint=detail&&(j%2===0||i===0||i===count-1)?0xeab948:color;
        const t=cuts[j-1],u=cuts[j];
        face('cloth',tint,point(a,t),point(b,t),point(b,u),point(a,u));
      }
    }
  }

  for(let j=0;j<=bays;j++){
    const z=station(j),y=height(z),end=j===0||j===bays;
    if(timber)trestle(z);else abutment(z);
    if(j<bays){
      if(timber)timberRoad(z,station(j+1));
      else {arch(z,station(j+1));stoneRoad(z,station(j+1));}
    }
    for(const s of sides){
      if(timber){
        box('wood',oak,s*3.27,y-.72,z,.44,2.03,.44);
        if(detail)for(const h of [-.41,.75,1.17])box('solid',iron,s*3.27,y+h,z,.467,.108,.477);
      }
      const x=timber?3.27:3.57;
      if(end){
        // Offset pole and beacon on the wide end caps.
        if(timber)box('wood',oak,s*3.61,y+.89,z,.76,.42,.43);
        standard(s,z);
      }
      if(end || (j%2===1 && (s===1)===(j%4===1))){
        sentinel(s*(timber?3.39:3.42),y+(timber?1.31:detail?1.414:1.31),z);
      }else if(detail){
        round(facing,timber?oak:cap,s*x,y+(timber?1.31:1.414),z,.27,.12,.29,6);
      }
    }
  }
}

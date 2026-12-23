import * as T from 'three';

const el=id=>document.getElementById(id);
const dayMinutes=1440, cycleMinutes=10, periodMs=cycleMinutes*60_000;
const presets=[900,1005,720,0,375,1065,435];
function formatTime(minutes){
  const digits=n=>String(n).padStart(2,'0');
  return digits(Math.floor(minutes/60))+':'+digits(Math.floor(minutes%60));
}

// The day clock is separate from wind, flight and their clamped simulation steps.
// Keep fractional minutes when paused. Only update the controls on minute changes.
export function timeControls(refresh){
  const dial=el('timeOfDay'),preset=el('sunlight'),cycle=el('cycleToggle');
  const automatic=el('autoTime'),toggle=el('timeToggle');
  const search=new URLSearchParams(location.search);
  const startAuto=search.has('auto');
  let base=search.has('night')||location.hash==='#night'?0:search.has('morning')?435:startAuto?540:location.hash==='#showcase'?963:900;
  let lastDay=base>=360&&base<1080?base:900;
  let running=false,suspended=false,epoch=0,shown=-1;
  const current=()=>running&&!suspended?(base+(performance.now()-epoch)*dayMinutes/periodMs)%dayMinutes:base;
  function display(t){
    const minute=Math.floor(t);
    if(shown===minute)return;
    const dark=minute<360||minute>=1080;
    const label=formatTime(minute);
    dial.value=minute;
    dial.setAttribute('aria-valuetext',label);
    el('timeReadout').textContent=label;
    el('hudTime').textContent=label;
    if(shown<0){
      const match=presets.indexOf(t);
      preset.value=running||match<0?'custom':String(match);
      preset.querySelector('[value=custom]').textContent=running?'Auto':'Custom';
      automatic.checked=running;
      cycle.setAttribute('aria-pressed',String(running));
      cycle.title=running?'Pause the day / night cycle (T)':'Auto day / night · '+cycleMinutes+' minutes (T)';
      el('cycleLabel').textContent=running?'Pause':'Auto';
    }
    if(shown<0||dark!==(shown<360||shown>=1080)){
      toggle.querySelector('use').setAttribute('href',dark?'#sun':'#crescent');
      toggle.title=dark?'Return to daylight (N)':'Switch to night (N)';
      toggle.setAttribute('aria-label',toggle.title);
      document.body.classList.toggle('moonlit',dark);
    }
    shown=minute;
  }
  function set(t,play=false){
    base=t;epoch=performance.now();running=play;
    if(t>=360&&t<1080)lastDay=t;
    shown=-1;display(t);refresh();
  }
  function toggleAuto(){
    set(current(),!running);
    return running?'Auto · '+cycleMinutes+' minutes per day':'Paused · '+formatTime(base);
  }
  function toggleTime(){
    const t=current();
    if(t>=360&&t<1080){lastDay=t;set(0);}
    else set(lastDay);
    return preset.value==='custom'?formatTime(base):preset.selectedOptions[0].textContent;
  }
  preset.onchange=()=>set(presets[+preset.value]);
  dial.oninput=()=>set(+dial.value);
  automatic.onchange=toggleAuto;
  display(base);
  return {
    start(){if(startAuto)set(base,true);},
    // Keep the chosen mode and fractional time across background intervals.
    setSuspended(value){
      if(value===suspended)return;
      base=current();epoch=performance.now();suspended=value;
    },
    sample(){const t=current();display(t);return t/60;},
    toggleTime,toggleAuto,afternoon:()=>set(963),reset:()=>set(900)
  };
}

// Distance in hours from the nearest sunrise or sunset, positive in daylight.
// Interpolate radiance in linear light. At blue hour neither sun nor moon casts
// a strong shadow, so a single shadow map can serve both moving light sources.
const keys=[
  // hours, darkness, gold, direct tint / power, sky tint / power, fog, density, exposure
  [-6,    1,    0,    0x99c3ff,.81,0x7da8ef,.58,0x334e75,.00140,1.02],
  [-2,    1,    0,    0x99c3ff,.65,0x7da8ef,.58,0x334e75,.00140,1.02],
  [-1.3,  .988, .05,  0xa5c5ff,.39,0x849de3,.68,0x4b5b8c,.00146,1.03],
  [-.45,  .855, .64,  0xa5c5ff,0,  0xabb3eb,.82,0x916e8e,.00155,1.10],
  [-.22,  .77,  .87,  0xff8352,0,  0xb9bde9,.86,0xbb8080,.00154,1.11],
  [0,     .61,  1,    0xff8848,.45,0xccc5df,.92,0xd28e78,.00148,1.11],
  [.55,   .21,  1,    0xff9955,2.6,0xe5d5e6,1.01,0xe7a683,.00136,1.09],
  [1.25,  0,    1,    0xffb274,4.2,0xffe9e6,1.14,0xe8bd9d,.00121,1.06],
  [3,     0,    0,    0xffe2bd,3.1,0xd0e5ff,1.4,0xb8d7f3,.00107,1.02],
  [6,     0,    0,    0xfff5df,2.85,0xd6e8ff,1.57,0xb4d5ee,.00092,.97]
].map(([at,night,warmth,direct,power,sky,fill,fog,density,exposure])=>({
  at,night,warmth,direct:new T.Color(direct),power,sky:new T.Color(sky),fill,fog:new T.Color(fog),density,exposure
}));

export function createLighting(sun,ambient,fog,renderer){
  const solar=new T.Vector3(),moon=new T.Vector3(),key=new T.Vector3();
  const ground=new T.Color(0xb59972),cool=new T.Color(0x7b789e);
  const light={solar,moon,key,night:0,warmth:0,density:0,update};
  let previous;
  function update(hour,cinematic=false){
    const stamp=hour+(cinematic?25:0);
    if(stamp===previous)return;
    previous=stamp;
    const noon=hour-12,midnight=hour>12?hour-24:hour;
    const distance=6-Math.abs(noon);
    let i=1;
    while(keys[i].at<distance)i++;
    const a=keys[i-1],b=keys[i];
    const f=T.MathUtils.smoothstep(distance,a.at,b.at);
    const lerp=(x,y)=>x+(y-x)*f;
    light.night=lerp(a.night,b.night);
    light.warmth=lerp(a.warmth,b.warmth);
    light.density=lerp(a.density,b.density);
    sun.color.lerpColors(a.direct,b.direct,f);
    sun.intensity=lerp(a.power,b.power);
    ambient.color.lerpColors(a.sky,b.sky,f);
    ambient.intensity=lerp(a.fill,b.fill);
    ambient.groundColor.lerpColors(ground,cool,light.night);
    fog.color.lerpColors(a.fog,b.fog,f);
    renderer.toneMappingExposure=lerp(a.exposure,b.exposure);

    if(cinematic){
      const day=1-light.night;
      // Preserve a cool sky fill in the shade of warm, low afternoon sun.
      sun.intensity*=1+.17*day;
      sun.color.lerp(new T.Color(0xffe7c6),.35*day);
      ambient.color.lerp(new T.Color(0xb7d4ff),.57*day);
      ambient.intensity*=1-.1*day;
      ambient.groundColor.lerp(new T.Color(0xac9373),.65*day);
      fog.color.lerp(new T.Color(0xb4d5f7),.41*day);
      light.density*=.89;
    }
    // Separate orbits let the stars and moon appear as the sun sinks below the ridge.
    const c=Math.cos(noon*Math.PI/12);
    const elevation=c*(.766+.259*c*c);
    const azimuth=noon*(.376+.001*noon*noon);
    solar.setFromSphericalCoords(1,Math.PI/2-elevation,-azimuth);
    moon.setFromSphericalCoords(1,Math.PI/2-.283*Math.cos(midnight*.22),Math.PI+.065+midnight*.225);
    key.copy(distance<-.34?moon:solar);
    key.y=Math.max(.094,key.y);
    key.normalize();
  }
  return light;
}

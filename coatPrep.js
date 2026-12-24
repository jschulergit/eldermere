import {acceptCoat,cachedCoat} from './beasts.js';
import {contours} from './coatSources.js';

// One transferable result at a time. Rebuild demand each frame instead of
// queuing a trail of animals left behind on a flight across the island.
export function coatPreparation(){
  const needed=new Set(),sent=new Set();
  const stats={started:0,prepared:0,discarded:0,errors:0};
  let worker=null,busy=null,destination=null,timer;
  let enabled=typeof Worker!=='undefined';
  function stop(){
    clearTimeout(timer);
    worker?.terminate();
    worker=null;busy=destination=null;sent.clear();
  }
  function fail(){
    stats.errors++;
    enabled=false;
    stop(); // Fall back to main-thread idle work on the next frame.
  }
  function receive({data}){
    const {animal}=data;
    if(!busy||busy.id!==animal.id)return;
    busy=null;
    if((destination?.id===animal.id||needed.has(animal.id))&&!cachedCoat(animal)){
      acceptCoat(animal,data);
      stats.prepared++;
    }else stats.discarded++;
    // Release the worker heap and its copies of the sculpts between trips.
    timer=setTimeout(stop,15000);
    if(destination&&(destination.id===animal.id||cachedCoat(destination)))destination=null;
    if(destination)start(destination);
  }
  function start(a){
    if(!enabled||!contours[a.species])return false;
    if(busy||cachedCoat(a))return true;
    clearTimeout(timer);
    try{
      if(!worker){
        const packed=globalThis.elderWorker?.('coatWorker.js');
        worker=new Worker(packed||'./coatWorker.js',{type:packed?'classic':'module',name:'Wildlife coats'});
        worker.onmessage=receive;
        worker.onerror=worker.onmessageerror=fail;
      }
      const {id,species,variant,seed}=a;
      busy={id,species,variant,seed};
      let source;
      if(!sent.has(species)){
        // The page retains its originals for immediate foreground misses.
        const {points,faces}=contours[species];
        source={points:points.slice(),faces:faces.slice()};
        sent.add(species);
      }
      worker.postMessage({animal:busy,source},source?[source.points.buffer,source.faces.buffer]:[]);
      stats.started++;
      return true;
    }catch{fail();return false;}
  }
  return {needed,start,stats,stop,
    aim(a){
      destination=a&&!cachedCoat(a)?a:null;
      if(destination)start(destination);
    }
  };
}

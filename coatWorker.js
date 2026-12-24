import {buildCoat} from './beasts.js';
import {contours} from './coatSources.js';

self.onmessage=({data:{animal,source}})=>{
  if(source)contours[animal.species]=source;
  const geo=buildCoat(animal);
  const index=geo.index.array,attributes={},transfer=[index.buffer];
  for(const [name,{array,itemSize}] of Object.entries(geo.attributes)){
    attributes[name]={array,itemSize};
    transfer.push(array.buffer);
  }
  self.postMessage({animal,index,attributes},transfer);
};

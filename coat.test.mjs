// node --test coat.test.mjs
// Exercise the shipped worker with real transfer lists, no browser or GPU.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {isMainThread,parentPort,Worker} from 'node:worker_threads';
import {createHash} from 'node:crypto';
import {beastDispose,buildCoat,cachedCoat,coatStats,makeBeast} from './beasts.js';
import {decodeContours} from './coatSources.js';
import {coatPreparation} from './coatPrep.js';

if(!isMainThread){
  globalThis.self={postMessage:(data,transfer)=>parentPort.postMessage(data,transfer)};
  await import('./coatWorker.js');
  parentPort.on('message',data=>self.onmessage({data}));
}else{
  for(const name of ['hart.bin','fauna.bin']){
    const bytes=readFileSync(new URL('./assets/'+name,import.meta.url));
    decodeContours(name,bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
  }
  const rig=a=>makeBeast(a.species,a.seed,a.variant,true).root;
  const mesh=root=>root.children[0];
  function digest(geo){
    const hash=createHash('sha256');
    for(const a of [...Object.values(geo.attributes),geo.index])hash.update(a.array);
    return hash.digest('hex');
  }
  test('the two same-palette boars are stable across eviction and reversed creation order',()=>{
    const a={species:'boar',variant:'male',seed:59745494};
    const b={...a,seed:82253816};
    const first=rig(a),second=rig(b),duplicate=rig(a);
    const one=digest(mesh(first).geometry),two=digest(mesh(second).geometry);
    assert.notEqual(one,two);
    assert.equal(mesh(first).geometry.index.array,mesh(second).geometry.index.array);
    assert.notEqual(mesh(first).geometry.index,mesh(second).geometry.index);
    assert.equal(mesh(first).geometry,mesh(duplicate).geometry);
    assert.notEqual(mesh(first).skeleton,mesh(duplicate).skeleton);
    assert.notEqual(mesh(first).skeleton.bones[0],mesh(duplicate).skeleton.bones[0]);
    beastDispose(first);beastDispose(second);
    const forceEviction=()=>{
      for(let i=0;i<5;i++){
        beastDispose(rig({species:'deer',variant:'male',seed:2301+i}));
        assert.ok(coatStats.idleBytes<=coatStats.idleLimit);
      }
    };
    forceEviction();
    assert.equal(cachedCoat(b),false);
    assert.equal(cachedCoat(a),true);
    assert.equal(digest(mesh(duplicate).geometry),one);
    beastDispose(duplicate);
    forceEviction();
    assert.equal(cachedCoat(a),false);
    for(const [animal,expected] of [[b,two],[a,one]]){
      const root=rig(animal);
      assert.equal(digest(mesh(root).geometry),expected);
      beastDispose(root);
    }
    assert.equal(coatStats.activeBytes,0);
  });

  test('worker coats match synchronous builds and discard stale or already visible results',{timeout:30000},async t=>{
    let done;
    globalThis.Worker=class extends Worker{
      constructor(){
        super(new URL(import.meta.url));
        this.on('message',data=>{this.onmessage({data});done?.();});
        this.on('error',error=>{throw error;});
      }
    };
    const prep=coatPreparation();
    t.after(()=>{prep.stop();delete globalThis.Worker;});
    const next=()=>new Promise(resolve=>{done=resolve;});
    let id=0;
    const animal=species=>({id:++id,species,variant:'male',seed:2916+id});
    for(const species of ['boar','deer','goat','fox','rabbit','squirrel']){
      const a=animal(species);
      prep.needed.clear();prep.needed.add(a.id);
      assert.equal(prep.start(a),true);
      const baseline=buildCoat(a);
      await next();
      assert.equal(cachedCoat(a),true);
      const root=rig(a);
      assert.equal(digest(mesh(root).geometry),digest(baseline));
      beastDispose(root);
    }
    const old=animal('boar'),latest=animal('goat');
    prep.aim(old);prep.aim(latest);
    await next();await next();
    assert.equal(cachedCoat(old),false);
    assert.equal(cachedCoat(latest),true);
    const close=animal('deer');
    prep.aim(close);
    const root=rig(close);
    assert.ok(mesh(root).geometry.attributes.pelage);
    await next();
    const again=rig(close);
    assert.equal(mesh(root).geometry,mesh(again).geometry);
    beastDispose(root);beastDispose(again);
    assert.equal(prep.stats.discarded,2);
    assert.equal(prep.stats.prepared,7);
    assert.equal(prep.stats.errors,0);
    assert.equal(coatStats.activeBytes,0);
    assert.ok(coatStats.idleBytes<=coatStats.idleLimit);
  });

  test('a blocked module worker returns scheduling to the main thread',t=>{
    globalThis.Worker=class{constructor(){throw Error('Worker disabled');}};
    t.after(()=>{delete globalThis.Worker;});
    const prep=coatPreparation();
    const animal={id:9,species:'boar',variant:'female',seed:18573};
    assert.equal(prep.start(animal),false);
    assert.equal(prep.start(animal),false);
    assert.equal(prep.stats.errors,1);
    const root=rig(animal);
    assert.ok(mesh(root).geometry.attributes.pelage);
    beastDispose(root);
  });
}

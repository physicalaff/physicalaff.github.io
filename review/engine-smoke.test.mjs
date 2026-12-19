/*
 * Real WASM integration test; no operating-system browser / npm packages.
 * Use Node 20+ under the repository root: node --test review/*.test.mjs
 * The outer PGN worker uses its REAL entry point. The nested Web Worker
 * transport is substituted with a VM that loads the unmodified browser script,
 * serves the single permitted WASM URL from disk and uses native WASM.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { SAMPLE_PGN } from './review-core.mjs';

export async function reviewThroughWorker(pgn) {
  const events=[], downloads=[], engineInputs=[];
  const base='https://local-test.invalid/review/stockfish-19-lite-single.';
  const wasm=await readFile(new URL('./stockfish-19-lite-single.wasm',import.meta.url));
  let finish, abort;
  const complete=new Promise((resolve,reject)=>{finish=resolve;abort=reject;});
  let timer;
  class SandboxedEngine {
    constructor(url) {
      assert.equal(url.href,new URL('./stockfish-19-lite-single.js',import.meta.url).href);
      this.closed=false;
      const ctx={
        location:new URL(base+'js'), onmessage:null,
        fetch:async u=>{
          downloads.push(String(u)); assert.equal(String(u),base+'wasm');
          return new Response(wasm,{status:200,headers:{'content-type':'application/wasm'}});
        },
        WorkerGlobalScope:class{}, console:{log(){},warn(){},error(){}}, URL, URLSearchParams, TextEncoder, TextDecoder,
        WebAssembly, ReadableStream, Response, Headers, MessageChannel, performance, setTimeout,clearTimeout,
        postMessage:data=>{if(!this.closed) queueMicrotask(()=>this.onmessage?.({data}));},
        close:()=>{this.closed=true;}
      };
      ctx.self=ctx;
      this.context=vm.createContext(ctx);
      vm.runInContext(readFileSync(url,'utf8'),this.context,{filename:'stockfish-19-lite-single.js'});
    }
    postMessage(data) {
      engineInputs.push(data);
      queueMicrotask(()=>{if(!this.closed)this.context.onmessage({data});});
    }
    terminate(){this.closed=true;}
  }
  const oldWorker=globalThis.Worker, oldSelf=globalThis.self;
  globalThis.Worker=SandboxedEngine;
  globalThis.self={postMessage:data=>{events.push(data);if(data.type==='error')abort(Error(data.code));if(data.type==='result')finish(data);},close(){}};
  try {
    await import('./review-worker.mjs?smoke='+encodeURIComponent(pgn.length+'-'+Date.now()));
    globalThis.self.onmessage({data:{pgn}}).catch(abort);
    const result=await Promise.race([complete,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Web worker timed out')),30000);})]);
    return {result,events,downloads,engineInputs};
  } finally {clearTimeout(timer);globalThis.Worker=oldWorker;globalThis.self=oldSelf;}
}

test('real Stockfish browser WASM, actual worker, bounded searches and white-oriented sample moments',async()=>{
  const {result,events,downloads,engineInputs}=await reviewThroughWorker(SAMPLE_PGN);
  assert.equal(result.plies,13);
  assert.equal(result.result,'1-0');
  assert.equal(result.moments.length,3);
  assert.equal(events.at(-2).done,14);
  assert.equal(downloads.length,1);
  assert.equal(engineInputs.filter(x=>x.startsWith('go ')).length,13); // final checkmate handled on board
  assert.ok(engineInputs.includes('go depth 11 nodes 6500'));
  assert.ok(engineInputs.includes('position startpos moves e2e4 e7e5'));
  for(const [i,m] of result.moments.entries()){
    assert.equal(m.rank,i+1);assert.ok(m.fenBefore!==m.fenAfter);assert.ok(m.beforeLabel && m.afterLabel);
    if(i)assert.ok(Math.abs(result.moments[i-1].change)>=Math.abs(m.change));
    assert.ok(m.candidate);
  }
  // 5...Bxd1 captures a queen and allows a forced mate on d5.
  assert.ok(result.moments.some(m=>m.san==='Bxd1' && m.change>0));
});

test('UI event flow: previous input, real local review, results-only CTA, boards, download, language, rejection and cancellation',async()=>{
  // Minimal DOM/Canvas API surface, not a substitute for an actual browser.
  const html=await readFile(new URL('./index.html',import.meta.url),'utf8');
  const ids=new Map(),l10n=[],stored=new Map(),clicked=[],layers=[],globals={};
  const ctx={createLinearGradient:()=>({addColorStop(){}}),measureText:s=>({width:s.length*8}),fillRect(){},
    fillText(s){layers.push(s);},...Object.fromEntries(['save','restore','translate','scale','stroke','strokeRect','fill','arc','beginPath','roundRect'].map(k=>[k,()=>{}]))};
  const interesting=[];
  class Element {
    constructor(tag='div'){this.tag=tag;this.listeners={};this.attributes={};this.children=[];this.dataset={};this.value='';this.textContent='';this.classList={toggle(){}};this.disabled=false;this.hidden=false;}
    addEventListener(type,fn){this.listeners[type]=fn;}
    setAttribute(k,v){this.attributes[k]=v;} removeAttribute(k){delete this.attributes[k];}
    replaceChildren(){this.children.length=0;} append(...els){this.children.push(...els);}
    focus(){interesting.push(this.id);} scrollIntoView(){} getBoundingClientRect(){return {top:30,bottom:400};}
    click(){if(this.tag==='a')clicked.push({href:this.href,download:this.download});return this.listeners.click?.();}
    remove(){} getContext(){return ctx;} toBlob(cb){cb(new Blob(['test-double PNG'],{type:'image/png'}));}
  }
  for(const [,tag,attrs] of html.matchAll(/<([a-z][\w-]*)\b([^>]*)>/gi)){
    const e=new Element(tag),id=/\bid="([^"]+)"/.exec(attrs)?.[1],t=/data-t="([^"]+)"/.exec(attrs)?.[1];
    if(id){e.id=id;ids.set(id,e);}if(t){e.dataset.t=t;l10n.push(e);}if(/\bhidden\b/.test(attrs))e.hidden=true;
  }
  const setGlobal=(k,v)=>{globals[k]=Object.getOwnPropertyDescriptor(globalThis,k);Object.defineProperty(globalThis,k,{configurable:true,writable:true,value:v});};
  const by=k=>{assert.ok(ids.has(k),'DOM element '+k);return ids.get(k);};
  const realSetTimeout=setTimeout;let run;
  class BrowserWorker {
    constructor(url,opts){assert.equal(url.pathname.split('/').pop(),'review-worker.mjs');assert.equal(opts.type,'module');this.closed=false;}
    postMessage({pgn}){run=Promise.resolve().then(async()=>{
      if(this.closed)return;
      try{const x=await reviewThroughWorker(pgn);for(const data of x.events){if(!this.closed)this.onmessage({data});}}
      catch(ex){if(!this.closed)this.onmessage({data:{type:'error',code:ex.message}});}
    });}
    terminate(){this.closed=true;}
  }
  try {
    setGlobal('document',{documentElement:{},body:new Element('body'),getElementById:by,querySelectorAll:()=>l10n,createElement:t=>new Element(t)});
    setGlobal('window',{addEventListener(){},innerHeight:800});setGlobal('navigator',{language:'en'});
    setGlobal('localStorage',{getItem:k=>stored.get(k),setItem:(k,v)=>stored.set(k,v)});
    setGlobal('Path2D',class {});setGlobal('Worker',BrowserWorker);
    setGlobal('setTimeout',(...a)=>{const t=realSetTimeout(...a);if(a[1]===30000)t.unref();return t;});
    await import('./app.mjs?test=controls');
    assert.equal(by('results').hidden,true);assert.equal(by('download').hidden,true);assert.equal(document.documentElement.lang,'en');
    by('pgn').value='keep my original';by('sample').click();assert.equal(by('pgn').value,SAMPLE_PGN);
    by('sample').click();assert.equal(by('pgn').value,'keep my original');assert.equal(run,undefined);
    by('sample').click();by('analyze').click();assert.equal(by('pgn').readOnly,true);await run;
    assert.equal(by('pgn').readOnly,false);assert.equal(by('results').hidden,false);assert.equal(by('download').hidden,false);assert.equal(interesting.at(-1),'results-heading');
    const list=by('moment-list');assert.equal(list.children.length,3);assert.equal(by('position-title').textContent,'5… Bxd1');
    assert.equal(by('status').textContent,'Review complete.');assert.equal(list.children[0].attributes['aria-pressed'],'true');
    const after=by('board').attributes['aria-label'];by('before').click();assert.notEqual(by('board').attributes['aria-label'],after);
    by('after').click();assert.equal(by('board').attributes['aria-label'],after);
    list.children[1].click();assert.equal(list.children[0].attributes['aria-pressed'],'false');assert.equal(list.children[1].attributes['aria-pressed'],'true');
    const expectedMove=by('position-title').textContent;await by('download').click();assert.equal(clicked.at(-1).download,'knight-chess-position.png');assert.ok(layers.includes(expectedMove));
    assert.equal(by('download-status').textContent,'PNG download started.');
    by('lang').click();assert.equal(document.documentElement.lang,'ru');assert.equal(by('download-status').textContent,'Загрузка PNG началась.');
    assert.deepEqual([...stored],[['knight-lang','ru']]);
    by('pgn').value='1. e4 *';by('pgn').listeners.input();assert.equal(by('results').hidden,true);by('analyze').click();await run;
    assert.equal(by('pgn').attributes['aria-invalid'],'true');assert.match(by('status').textContent,/завершённую/);
    by('pgn').value=SAMPLE_PGN;by('analyze').click();by('cancel').click();await run;
    assert.equal(by('pgn').readOnly,false);assert.equal(by('results').hidden,true);assert.match(by('status').textContent,/остановлен/);
    assert.equal(by('pgn').value,SAMPLE_PGN);assert.equal(stored.size,1);
  } finally {for(const [k,d] of Object.entries(globals))if(d)Object.defineProperty(globalThis,k,d);else delete globalThis[k];}
});

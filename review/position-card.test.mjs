import test from 'node:test';
import assert from 'node:assert/strict';
import {describePositionCard, renderPositionBoard, renderPositionCard, downloadPositionCard} from './position-card.mjs';

// Isolated canvas recorder keeps the unit suite independent of DOM/native
// packages. It checks positions, public copy, and both export contracts.
globalThis.Path2D ??= class { constructor(geometry) { this.geometry=geometry; } };
const oldFen='rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq e6 0 2';
const fen='rnbqkbnr/pppp1ppp/8/4p3/4P3/5P2/PPPP2PP/RNBQKBNR b KQkq - 0 2';
const args={fen,moveLabel:'2. f3',before:'+1.26',after:'−1.04',lastMove:{from:'f2',to:'f3'}};
function fixture(){
  const text=[],rect=[],attr=new Map();
  const ctx={
    createLinearGradient:()=>({addColorStop(){}}),
    measureText:s=>({width:s.length*11}),
    fillText(s){text.push(s);},
    fillRect(x,y,w,h){rect.push({x,y,w,h,fill:this.fillStyle});}
  };
  for(const name of ['save','restore','translate','scale','stroke','strokeRect','fill','arc','beginPath','roundRect']) ctx[name]=()=>{};
  const canvas={getContext:()=>ctx,setAttribute:(k,v)=>attr.set(k,v)};
  return {canvas,text,rect,attr};
}
function marked(f) {
  const board=f.rect.filter(r=>r.w===72 && r.h===72);
  assert.equal(board.length,64);
  return board.flatMap((r,i)=>['#ece3a0','#bda95c'].includes(r.fill)?['abcdefgh'[i%8]+(8-(i>>3))]:[]);
}

test('draws a complete White-at-bottom board and passes supplied scores through unchanged',()=>{
  const f=fixture();
  assert.equal(renderPositionCard(f.canvas,args),f.canvas);
  assert.equal(f.canvas.width,1200);assert.equal(f.canvas.height,840);
  assert.deepEqual(marked(f),['f3','f2']);
  const cells=f.rect.filter(r=>r.w===72&&r.h===72);
  assert.equal(cells[0].fill,'#cbd0df'); // a8 is light
  assert.equal(cells[56].fill,'#69708d'); // a1 is dark
  for(const s of ['2. f3','+1.26','−1.04','Black to move','Scores from White’s perspective.','physicalaff.github.io']) assert.ok(f.text.includes(s),s);
  assert.equal(f.attr.get('role'),'img');
  assert.equal(f.attr.get('aria-label'),describePositionCard(args));
  assert.match(f.attr.get('aria-label'),/King: e1/);
  assert.match(f.attr.get('aria-label'),/Knight: b8, g8/);
});

test('Russian caption lists pieces and side to move without personal game headers',()=>{
  const s=describePositionCard({...args,lang:'ru',White:'private-player',Black:'other-player',Event:'Club 9'});
  assert.match(s,/Позиция после хода: 2\. f3/);
  assert.match(s,/До хода \+1\.26, После хода −1\.04/);
  assert.match(s,/Ход чёрных/);assert.match(s,/Белые — Король: e1/);
  assert.match(s,/Чёрные — Король: e8/);assert.doesNotMatch(s,/player|Club/);
});

test('fixture inputs using separate SAN and FENs produce the same labels and highlights',()=>{
  const f=fixture();
  renderPositionCard(f.canvas,{fenBefore:oldFen,fenAfter:fen,san:'f3',moveNumber:2,color:'w',beforeLabel:'+1.26',afterLabel:'−1.04'});
  assert.deepEqual(marked(f),['f3','f2']);assert.ok(f.text.includes('2. f3'));
});

test('no highlight is invented for an arbitrary starting diagram or an invalid square',()=>{
  const f=fixture();renderPositionCard(f.canvas,{...args,lastMove:{from:'a0',to:'b1'}});
  assert.deepEqual(marked(f),[]);
});

test('on-page board does not require evaluations and provides an equivalent text diagram',()=>{
  const f=fixture();
  renderPositionBoard(f.canvas,{fen,lastMove:{from:'f2',to:'f3'},lang:'ru'});
  assert.deepEqual([f.canvas.width,f.canvas.height],[640,640]);
  assert.deepEqual(marked(f),['f3','f2']);
  assert.equal(f.attr.get('role'),'img');
  assert.match(f.attr.get('aria-label'),/^Ход чёрных\. Белые — Король: e1/);
});

test('infers standard castling king squares even when both pieces move',()=>{
  const f=fixture();renderPositionCard(f.canvas,{fenBefore:'r3k2r/8/8/8/8/8/8/4K3 b kq - 0 12',fenAfter:'2kr3r/8/8/8/8/8/8/4K3 w - - 1 13',san:'O-O-O',moveNumber:12,color:'b',beforeLabel:'−M3',afterLabel:'M2'});
  assert.deepEqual(marked(f),['c8','e8']);assert.ok(f.text.includes('12… O-O-O'));
  assert.ok(f.text.includes('−M3'));assert.ok(f.text.includes('M2'));
});

test('handles en passant and promotion diagrams including changed material',()=>{
  for(const [fromFen,toFen,want] of [
    ['4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 5','4k3/8/3P4/8/8/8/8/4K3 b - - 0 5',['d6','e5']],
    ['4k2r/6P1/8/8/8/8/8/4K3 w - - 0 7','4k2Q/8/8/8/8/8/8/4K3 b - - 0 7',['h8','g7']]
  ]) {
    const f=fixture();renderPositionCard(f.canvas,{fen:toFen,fenBefore:fromFen,before:'+0.00',after:'M1'});
    assert.deepEqual(marked(f),want);
  }
});

test('rejects malformed or oversized data rather than producing a misleading card',()=>{
  for(const bad of [null,'','8/8/8/8/8/8/8 w - - 0 1','11/8/8/8/8/8/8/8 w - - 0 1',
    '8/8/8/8/8/8/8/8 z - - 0 1','8/8/8/8/8/8/8/<svg> w - - 0 1',
    '8/8/8/8/8/8/8/8 w - a1 0 1','8/8/8/8/8/8/8/8 w - - nope 1','x'.repeat(500)]) {
    assert.throws(()=>describePositionCard({...args,fen:bad}),/Invalid FEN/);
  }
  for(const bad of ['',{},'+0.40\n−2.00','−3\u202e0','+123'.repeat(100)]) {
    assert.throws(()=>describePositionCard({...args,after:bad}),/evaluation/);
  }
  assert.throws(()=>renderPositionCard({getContext:()=>null},args),/Canvas 2D/);
});

test('download uses a local PNG blob and fixed filename, and cleans up the temporary link',async t=>{
  const canvas=fixture().canvas;
  const order=[];let revoked=null,cleanup;const blob=new Blob(['stub'],{type:'image/png'});
  const link={click(){order.push('click');},remove(){order.push('remove');}};
  canvas.toBlob=(cb,format)=>{assert.equal(format,'image/png');cb(blob);};
  const old=Object.getOwnPropertyDescriptor(globalThis,'document');
  Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement:tag=>tag==='canvas'?canvas:link,body:{append(el){assert.equal(el,link);order.push('append');}}}});
  t.after(()=>{if(old) Object.defineProperty(globalThis,'document',old);else delete globalThis.document;});
  t.mock.method(URL,'createObjectURL',b=>{assert.equal(b,blob);return 'blob:test-only';});
  t.mock.method(URL,'revokeObjectURL',u=>{revoked=u;});
  t.mock.method(globalThis,'setTimeout',cb=>{cleanup=cb;});
  await downloadPositionCard({...args,Event:'my event',White:'private name'});
  assert.deepEqual(order,['append','click','remove']);
  assert.equal(link.href,'blob:test-only');assert.equal(link.download,'knight-chess-position.png');
  cleanup();assert.equal(revoked,link.href);
  canvas.toBlob=cb=>cb(null);
  await assert.rejects(downloadPositionCard(args),/PNG export/);
  assert.deepEqual(order,['append','click','remove']);
});

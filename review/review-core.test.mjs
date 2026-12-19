import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess, DEFAULT_POSITION } from './chess.mjs';
import { parseGame, readScore, selectMoments, scoreLabel, evalAxis, gameCommand, SAMPLE_PGN, MAX_BYTES, MAX_PLIES } from './review-core.mjs';

const bad=(pgn,code)=>assert.throws(()=>parseGame(pgn),e=>e.code===code);
const setup=(fen,moves,end)=>`[SetUp "1"]\n[FEN "${fen}"]\n[Result "${end}"]\n\n${moves} ${end}`;
const cp = value=>({kind:'cp',value});

test('sample main line is 13 legal plies and the final board is white checkmate',()=>{
  const game=parseGame(SAMPLE_PGN);
  assert.equal(game.start,DEFAULT_POSITION);assert.equal(game.moves.length,13);
  assert.deepEqual(game.terminal,{kind:'finished-mate',value:1});
  assert.equal(game.moves[9].san,'Bxd1');assert.equal(game.moves[9].color,'b');
  assert.equal(game.moves[9].number,5);assert.equal(game.moves[9].uci,'g4d1');
  assert.equal(game.moves[12].before,game.moves[11].after);assert.ok(new Chess(game.moves.at(-1).after).isCheckmate());
  assert.equal(gameCommand(game,3),'position startpos moves e2e4 e7e5 g1f3');
});
test('completed samples may contain a BOM, annotations, variations and trailing comments',()=>{
  const g=parseGame('\ufeff[Result "1-0"]\r\n\r\n1. e4 {nice} e5 (1... c5) 2. Nf3 $1 Nc6 1-0 {retired}');
  assert.deepEqual(g.moves.map(m=>m.san),['e4','e5','Nf3','Nc6']);assert.equal(g.terminal,null);
  assert.equal(parseGame('1. e4 1/2-1/2 ; drawn by agreement').terminal,null);
});
test('in-progress markers and absent results never qualify, even with a header, variation or comment',()=>{
  for(const s of ['1. e4 e5 *','[Result "1-0"]\n\n1. e4 e5','1. e4 e5 {1-0}','1. e4 e5 ;1-0','1. e4 (1. d4 1-0)'])bad(s,'unfinished');
  bad('[Result "*"]\n\n1. e4 e5 1-0','mismatch');bad('','empty');bad('1-0','nomoves');
});
test('reject disagreement between headers, movetext and known terminal boards',()=>{
  bad('[Result "0-1"]\n\n1. e4 1-0','mismatch');bad(SAMPLE_PGN.replaceAll('1-0','0-1'),'mismatch');
  const g=parseGame('1. f3 e5 2. g4 Qh4# 0-1');assert.deepEqual(g.terminal,{kind:'finished-mate',value:-1});
  bad('1. f3 e5 2. g4 Qh4# 1/2-1/2','mismatch');bad('1. e4 e5 1-0\n\n1. d4 d5 0-1','invalid');
});
test('rejects variants, illegal SAN and main-line null moves',()=>{
  bad('[Variant "Chess960"]\n\n1. e4 e5 1-0','variant'); bad('1. e5 e4 1-0','invalid');bad('1. -- e5 0-1','invalid');
  bad('[SetUp "1"]\n\n1. e4 1-0','setup');
});
test('standard FEN setup uses correct turn, fullmove number, castling notation and complete history',()=>{
  const fen='4k2r/8/8/8/8/8/8/4K2R b Kk - 0 42';const g=parseGame(setup(fen,'42... O-O','0-1'));
  assert.equal(g.start,fen);assert.equal(g.moves[0].number,42);assert.equal(g.moves[0].color,'b');assert.equal(g.moves[0].uci,'e8g8');
  assert.equal(gameCommand(g,1),'position fen '+fen+' moves e8g8');assert.equal(g.terminal,null);
  assert.equal(selectMoments(g,[{score:cp(27),best:'e8g8'},{score:cp(35)}])[0].moveLabel,'42… O-O');
});
test('rejects positions where the idle king is in check; only legal moves reach the engine',()=>{
  const fen='4k3/8/8/8/8/8/1K2R3/8 w - - 0 1';bad(setup(fen,'1. Ka2','1-0'),'setup');
});
test('stalemate and bare kings are position draws, not estimated 0.00 or a resignation',()=>{
  const fen='k7/2Q5/2K5/8/8/8/8/8 w - - 0 37';const g=parseGame(setup(fen,'37. Qb6','1/2-1/2'));
  assert.deepEqual(g.terminal,{kind:'draw',value:0});assert.ok(new Chess(g.moves[0].after).isStalemate());
  bad(setup(fen,'37. Qb6','1-0'),'mismatch');assert.equal(scoreLabel(g.terminal),'½–½');
  assert.equal(parseGame(setup('4k3/8/8/8/8/8/1n6/1K6 w - - 0 1','1. Kxb2','1/2-1/2')).terminal.kind,'draw');
  assert.equal(parseGame('1. e4 e5 1-0').terminal,null);assert.equal(parseGame('1. e4 e5 1/2-1/2').terminal,null);
});
test('size counts actual UTF-8 bytes; turn limit rejects, never truncates silently',()=>{
  bad('a'.repeat(MAX_BYTES+1),'size');bad('♞'.repeat(Math.floor(MAX_BYTES/3)+1),'size');bad(null,'size');
  let p='';for(let i=1;i<=MAX_PLIES/2+2;i+=2)p+=`${i}. Nf3 Nf6 ${i+1}. Ng1 Ng8 `;bad(p+'1/2-1/2','length');
});
test('UCI principal variation only, exact estimates only, normalized to White with correct mate signs',()=>{
  const line='info depth 11 multipv 1 score cp -32 nodes 6490 pv e7e5';assert.deepEqual(readScore(line,'w'),cp(-32));assert.deepEqual(readScore(line,'b'),cp(32));
  for(const s of [line.replace('pv 1','pv 2'),line+' upperbound',line+' lowerbound','bestmove e2e4','info nodes 120'])assert.equal(readScore(s,'w'),null);
  assert.deepEqual(readScore('info score mate 3','b'),{kind:'mate',value:-3});assert.deepEqual(readScore('info score mate -2','b'),{kind:'mate',value:2});
  assert.deepEqual(readScore('info score mate 0','w'),{kind:'finished-mate',value:-1});
  assert.equal(scoreLabel(cp(32)),'+0.32');assert.equal(scoreLabel(cp(-32)),'−0.32');assert.equal(scoreLabel(cp(0)),'0.00');
  assert.equal(scoreLabel({kind:'mate',value:-3}),'−M3');assert.equal(scoreLabel({kind:'finished-mate',value:-1}),'0–1');
});
test('rank the biggest bounded swings, one score per boundary and three distinct moves at most',()=>{
  const g=parseGame('1. e4 e5 2. Nf3 Nc6 1-0');const scores=[0,5,230,-125,-110].map(n=>({score:cp(n),best:'a7a4'}));
  scores[2].best='g1f3';const moments=selectMoments(g,scores);
  assert.deepEqual(moments.map(m=>m.ply),[3,2,4]);assert.equal(moments[0].candidate,'Nf3');assert.equal(moments[1].candidate,'');
  assert.equal(moments[0].beforeLabel,'+2.30');assert.equal(moments[0].afterLabel,'−1.25');assert.ok(moments[0].change<0);
  assert.deepEqual(moments[0].lastMove,{from:'g1',to:'f3'});assert.equal(moments[0].fenBefore,g.moves[2].before);
  assert.ok(evalAxis(cp(100))-evalAxis(cp(0))>evalAxis(cp(1000))-evalAxis(cp(900)));
  assert.deepEqual(selectMoments(g,scores.map(()=>({score:cp(0)}))).map(m=>m.ply),[1,2,3]);
  assert.throws(()=>selectMoments(g,scores.slice(1)),e=>e.code==='engine');
});

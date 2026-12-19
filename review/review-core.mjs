/* Shared by the parsing worker and tests. PGNs never cross the network. */
import { Chess, DEFAULT_POSITION } from './chess.mjs';

export const MAX_BYTES = 96 * 1024;
export const MAX_PLIES = 240;
export const SEARCH = Object.freeze({ depth: 11, nodes: 6500 });
export const SAMPLE_PGN = `[Event "A miniature for study"]
[White "White"]
[Black "Black"]
[Result "1-0"]

1. e4 e5 2. Nf3 d6 3. Bc4 Bg4 4. Nc3 g6
5. Nxe5 Bxd1 6. Bxf7+ Ke7 7. Nd5# 1-0`;
const FINISHED = new Set(['1-0', '0-1', '1/2-1/2']);
export class ReviewError extends Error {
  constructor(code) { super(code); this.code = code; }
}
const fail = code => { throw new ReviewError(code); };

// Reject inconsistent setup positions before passing them to a native engine.
// The nominal FEN validator checks syntax, kings and pawns, not all legality.
function checkStart(fen) {
  if (fen === DEFAULT_POSITION) return;
  const fields = fen.split(' ');
  if (!/^\d{1,4}$/.test(fields[4]) || !/^[1-9]\d{0,3}$/.test(fields[5])) fail('setup');
  const board = new Chess(fen);
  const all = board.board().flat().filter(Boolean);
  for (const c of ['w', 'b']) {
    const pieces = all.filter(p => p.color === c);
    if (pieces.length > 16 || pieces.filter(p => p.type === 'p').length > 8) fail('setup');
  }
  const moving = board.turn(), king = all.find(p => p.type === 'k' && p.color !== moving);
  if (!king || board.isAttacked(king.square, moving)) fail('setup');
  for (const [right, c, k, r] of [['K','w','e1','h1'],['Q','w','e1','a1'],['k','b','e8','h8'],['q','b','e8','a8']]) {
    const K = board.get(k), R = board.get(r);
    if (fields[2].includes(right) && (K?.type !== 'k' || K.color !== c || R?.type !== 'r' || R.color !== c)) fail('setup');
  }
}

export function parseGame(value) {
  if (typeof value !== 'string' || value.length > MAX_BYTES || new TextEncoder().encode(value).length > MAX_BYTES) fail('size');
  const text = value.replace(/^\uFEFF/, '').trim();
  if (!text) fail('empty');
  // PGN comments and side variations do not count as a game result.
  // Removing comments here serves ONLY to inspect the final token. The
  // original text still has to parse and replay legally with chess.js.
  const plain = text.replace(/\{[^}]*\}/g, ' ').replace(/;[^\r\n]*/g, ' ').trim();
  const result = /(?:^|\s)(1-0|0-1|1\/2-1\/2)$/.exec(plain)?.[1];
  if (!FINISHED.has(result)) fail('unfinished');
  const tag = /^\s*\[Result\s+"([^"]+)"\s*\]/im.exec(text);
  if (tag && tag[1] !== result) fail('mismatch');
  const game = new Chess();
  try { game.loadPgn(text); } catch { fail('invalid'); }
  const headers = game.getHeaders();
  const variant = Object.entries(headers).find(([key]) => key.toLowerCase() === 'variant')?.[1];
  if (variant && !/^(?:standard|chess|from position)$/i.test(variant.trim())) fail('variant');
  if (headers.SetUp === '1' && !headers.FEN) fail('setup');
  // The cheap non-verbose pass bounds materialisation of FENs and move objects.
  const count = game.history().length;
  if (!count) fail('nomoves');
  if (count > MAX_PLIES) fail('length');
  const moves = game.history({ verbose: true }).map(m => {
    if (!/^[a-h][1-8]$/.test(m.from) || !/^[a-h][1-8]$/.test(m.to) || m.from === m.to || m.san === '--') fail('invalid');
    return { before: m.before, after: m.after, color: m.color, number: Number(m.before.split(' ')[5]),
      san: m.san, from: m.from, to: m.to, uci: m.from + m.to + (m.promotion || '') };
  });
  const start = moves[0].before;
  checkStart(start);
  let terminal = null;
  if (game.isCheckmate()) {
    const winner = game.turn() === 'b' ? 'w' : 'b';
    if (result !== (winner === 'w' ? '1-0' : '0-1')) fail('mismatch');
    terminal = { kind: 'finished-mate', value: winner === 'w' ? 1 : -1 };
  } else if (game.isStalemate() || game.isInsufficientMaterial()) {
    if (result !== '1/2-1/2') fail('mismatch');
    terminal = { kind: 'draw', value: 0 };
  }
  // Resignation, clock and agreed results are not position evaluations.
  return { start, result, moves, terminal };
}

// UCI scores are from the side to move. Only accept exact principal-variation
// scores, never a lower/upper bound. All public scores use White's viewpoint.
export function readScore(line, turn) {
  if (!line.startsWith('info ') || /\b(?:upperbound|lowerbound)\b/.test(line)) return null;
  const pv = /\bmultipv (\d+)/.exec(line);
  if (pv && pv[1] !== '1') return null;
  const match = /\bscore (cp|mate) (-?\d+)\b/.exec(line);
  if (!match) return null;
  const n = Number(match[2]) * (turn === 'w' ? 1 : -1);
  if (match[1] === 'mate' && n === 0) return { kind: 'finished-mate', value: turn === 'w' ? -1 : 1 };
  return { kind: match[1], value: n || 0 };
}
export function scoreLabel(score) {
  if (score.kind === 'draw') return '½–½';
  if (score.kind === 'finished-mate') return score.value > 0 ? '1–0' : '0–1';
  const sign = score.value < 0 ? '−' : score.value > 0 ? '+' : '';
  return sign + (score.kind === 'mate' ? 'M' + Math.abs(score.value) : (Math.abs(score.value) / 100).toFixed(2));
}
// A bounded heuristic, not a win probability. A rook swing in a level
// position matters more than a rook in a position already up three queens.
export function evalAxis(score) {
  if (score.kind === 'draw') return 0;
  if (score.kind === 'finished-mate' || score.kind === 'mate') return Math.sign(score.value);
  return Math.tanh(score.value / 400);
}
export function gameCommand(game, ply) {
  const pos = game.start === DEFAULT_POSITION ? 'startpos' : 'fen ' + game.start;
  return 'position ' + pos + (ply ? ' moves ' + game.moves.slice(0, ply).map(m => m.uci).join(' ') : '');
}

export function selectMoments(game, scores) {
  if (scores.length !== game.moves.length + 1 || scores.some(x => !x?.score)) fail('engine');
  return game.moves.map((move, i) => {
    const before = scores[i].score, after = scores[i + 1].score;
    const change = evalAxis(after) - evalAxis(before);
    return { ...move, ply: i + 1, change, beforeScore: before, afterScore: after, best: scores[i].best };
  }).sort((a,b) => Math.abs(b.change) - Math.abs(a.change) || a.ply - b.ply).slice(0, 3).map((m,index) => {
    let candidate = '';
    if (m.best && /^[a-h][1-8][a-h][1-8][nbrq]?$/.test(m.best)) {
      try { candidate = new Chess(m.before).move({ from: m.best.slice(0,2), to: m.best.slice(2,4), promotion: m.best[4] }).san; } catch { /* No invented line. */ }
    }
    return { ply: m.ply, rank: index + 1, moveNumber: m.number, color: m.color, san: m.san,
      moveLabel: m.number + (m.color === 'b' ? '…' : '.') + ' ' + m.san, lastMove: {from:m.from,to:m.to},
      fenBefore: m.before, fenAfter: m.after, beforeLabel: scoreLabel(m.beforeScore), afterLabel: scoreLabel(m.afterScore),
      change: m.change, candidate };
  });
}

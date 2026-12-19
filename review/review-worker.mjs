import { parseGame, readScore, selectMoments, gameCommand, SEARCH, ReviewError } from './review-core.mjs';

// Each review has an isolated worker and a fresh engine. No cross-game hash
// state, storage, server request, or URL carrying user input.
let busy = false;
self.onmessage = async ({ data }) => {
  if (busy) return;
  busy = true;
  let engine;
  let pending = null;
  const wait = (command, accept, timeout = 10000) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => { pending = null; reject(new ReviewError('timeout')); }, timeout);
    pending = {
      line: text => { if (accept(text)) { clearTimeout(timer); pending = null; resolve(text); } },
      error: () => { clearTimeout(timer); pending = null; reject(new ReviewError('engine')); }
    };
    engine.postMessage(command);
  });
  try {
    const game = parseGame(data.pgn);
    self.postMessage({ type: 'loading', total: game.moves.length + 1 });
    engine = new Worker(new URL('./stockfish-19-lite-single.js', import.meta.url));
    engine.onerror = event => { event.preventDefault(); pending?.error(); };
    engine.onmessageerror = () => pending?.error();
    engine.onmessage = ({ data: line }) => {
      if (typeof line !== 'string') return;
      for (const text of line.split(/\r?\n/)) pending?.line(text);
    };
    await wait('uci', line => line === 'uciok', 20000);
    engine.postMessage('setoption name Hash value 16');
    engine.postMessage('ucinewgame');
    await wait('isready', line => line === 'readyok');
    const scores = [];
    for (let ply = 0; ply <= game.moves.length; ply++) {
      if (ply === game.moves.length && game.terminal) {
        scores.push({ score: game.terminal });
      } else {
        const fen = ply ? game.moves[ply-1].after : game.start;
        const turn = fen.split(' ')[1];
        engine.postMessage(gameCommand(game, ply));
        let score = null;
        const last = await wait('go depth ' + SEARCH.depth + ' nodes ' + SEARCH.nodes, line => {
          score = readScore(line, turn) || score;
          return line.startsWith('bestmove ');
        });
        if (!score) throw new ReviewError('engine');
        scores.push({ score, best: last.split(/\s+/)[1] });
      }
      self.postMessage({ type:'progress', done: ply + 1, total: game.moves.length + 1 });
    }
    self.postMessage({ type:'result', result:game.result, plies:game.moves.length, moments:selectMoments(game, scores) });
  } catch (error) {
    self.postMessage({ type:'error', code: error instanceof ReviewError ? error.code : 'engine' });
  } finally { engine?.terminate(); self.close(); }
};

// Standalone renderer for completed-game review. All piece shapes are drawn
// from original, fixed vector geometry; this module requests no images or fonts.

const W = 1200, H = 840;
const FILES = 'abcdefgh';
const SANS = 'Arial, "Liberation Sans", "DejaVu Sans", sans-serif';
const MONO = 'Consolas, "Liberation Mono", "DejaVu Sans Mono", monospace';
const DOMAIN = 'physicalaff.github.io';
const T = {
  en: {
    series: 'POST-GAME STUDY', played: 'PLAYED MOVE', position: 'Position',
    diagram: 'Board after the move', white: 'White to move', black: 'Black to move',
    eval: 'Stockfish evaluation', before: 'Before', after: 'After',
    perspective: 'Scores from White’s perspective.',
    caption: 'Review your own game', sides: ['White', 'Black'],
    pieces: ['King', 'Queen', 'Rook', 'Bishop', 'Knight', 'Pawn']
  },
  ru: {
    series: 'РАЗБОР ПАРТИИ', played: 'СЫГРАННЫЙ ХОД', position: 'Позиция',
    diagram: 'Позиция после хода', white: 'Ход белых', black: 'Ход чёрных',
    eval: 'Оценка Stockfish', before: 'До хода', after: 'После хода',
    perspective: 'Оценки с точки зрения белых.',
    caption: 'Разобрать свою партию', sides: ['Белые', 'Чёрные'],
    pieces: ['Король', 'Ферзь', 'Ладья', 'Слон', 'Конь', 'Пешка']
  }
};

function readFen(fen) {
  if (typeof fen !== 'string' || fen.length > 200) throw new TypeError('Invalid FEN');
  const fields = fen.trim().split(/\s+/);
  if (fields.length !== 6 || !/^[wb]$/.test(fields[1]) ||
      !/^(?:-|K?Q?k?q?)$/.test(fields[2]) || !/^(?:-|[a-h][36])$/.test(fields[3]) ||
      !/^\d+$/.test(fields[4]) || !/^[1-9]\d*$/.test(fields[5])) {
    throw new TypeError('Invalid FEN');
  }
  const ranks = fields[0].split('/');
  if (ranks.length !== 8) throw new TypeError('Invalid FEN placement');
  const cells = [];
  for (const rank of ranks) {
    if (!/^[prnbqkPRNBQK1-8]+$/.test(rank) || /\d\d/.test(rank)) {
      throw new TypeError('Invalid FEN rank');
    }
    const start = cells.length;
    for (const p of rank) {
      if (p >= '1' && p <= '8') cells.push(...Array(Number(p)).fill(null));
      else cells.push(p);
    }
    if (cells.length - start !== 8) throw new TypeError('Invalid FEN rank width');
  }
  return {cells, turn: fields[1]};
}

const square = i => FILES[i % 8] + (8 - Math.floor(i / 8));
const side = p => p === null ? null : p === p.toUpperCase() ? 'w' : 'b';

function inferLast(before, after) {
  if (!before || before.turn === after.turn) return null;
  const from = [], to = [];
  let changes = 0;
  for (let i = 0; i < 64; i++) {
    const p = before.cells[i], q = after.cells[i];
    if (p === q) continue;
    changes++;
    if (side(p) === before.turn && !q) from.push(i);
    if (side(q) === before.turn && side(p) !== before.turn) to.push(i);
  }
  if ((changes === 2 || changes === 3) && from.length === 1 && to.length === 1) {
    return {from: square(from[0]), to: square(to[0])};
  }
  if (changes === 4 && from.length === 2 && to.length === 2) {
    const k0 = from.find(i => before.cells[i].toLowerCase() === 'k');
    const k1 = to.find(i => after.cells[i].toLowerCase() === 'k');
    if (k0 !== undefined && k1 !== undefined) return {from: square(k0), to: square(k1)};
  }
  return null;
}

function clean(value, maxLength) {
  if (typeof value !== 'string' && !(typeof value === 'number' && Number.isFinite(value))) return '';
  const s = String(value).trim();
  // Labels are plain text. Reject control/bidi overrides and oversized
  // strings instead of silently turning an engine score into a different one.
  return s.length <= maxLength && !/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/u.test(s) ? s : '';
}

function readBoard(o) {
  if (!o || typeof o !== 'object') throw new TypeError('Expected position data');
  const t = o.lang === 'ru' ? T.ru : T.en;
  const board = readFen(o.fen ?? o.fenAfter);
  const lm = o.lastMove;
  const last = lm && typeof lm.from === 'string' && /^[a-h][1-8]$/.test(lm.from) &&
    typeof lm.to === 'string' && /^[a-h][1-8]$/.test(lm.to) && lm.from !== lm.to
    ? {from: lm.from, to: lm.to}
    : inferLast(o.fenBefore ? readFen(o.fenBefore) : null, board);
  return {t, board, last};
}

function readCard(o) {
  const d=readBoard(o);
  const before=clean(o.before ?? o.beforeLabel,32), after=clean(o.after ?? o.afterLabel,32);
  if (!before || !after) throw new TypeError('Expected two evaluation labels');
  const san=clean(o.san,20), n=clean(o.moveNumber,10);
  const prefix=/^[1-9]\d*$/.test(n) && (o.color==='w'||o.color==='b') ? n+(o.color==='b'?'… ':'. ') : '';
  const move=clean(o.moveLabel,48) || (san && prefix+san) || d.t.position;
  return {...d,move,before,after};
}

function describeBoard({t, board}) {
  const lists = t.sides.map((label, ci) => {
    const groups = [...'kqrbnp'].map((type, ti) => {
      const piece = ci === 0 ? type.toUpperCase() : type;
      const squares = board.cells.flatMap((p, i) => p === piece ? [square(i)] : []);
      return squares.length ? t.pieces[ti] + ': ' + squares.join(', ') : '';
    }).filter(Boolean);
    return label + ' — ' + groups.join('; ');
  });
  return [board.turn==='w'?t.white:t.black,...lists].join('. ')+'.';
}
function describe(d) {
  const {t,move,before,after}=d;
  return [t.diagram+': '+move,t.eval+': '+t.before+' '+before+', '+t.after+' '+after,
    t.perspective.replace(/\.$/,''),describeBoard(d)].join('. ');
}

/** Plain-text equivalent for an accessible preview or a share caption. No PGN headers. */
export function describePositionCard(options) { return describe(readCard(options)); }

// Original Staunton-inspired silhouettes, in a 64 x 64 viewBox.
// Only these static constants are parsed as vector paths, never PGN or user text.
const SHAPES = {
  p: {
    body: 'M26 27 C23 25 22 22 22 19 C22 13 26.5 9 32 9 C37.5 9 42 13 42 19 C42 22 41 25 38 27 L36 29 C36.5 36 39 40 43 45 L43 49 L21 49 L21 45 C25 40 27.5 36 28 29 Z',
    trim: 'M27 29 Q32 31 37 29'
  },
  r: {
    body: 'M15 10 H23 V16 H28 V10 H36 V16 H41 V10 H49 V24 L44 29 L42 44 L46 48 H18 L22 44 L20 29 L15 24 Z',
    trim: 'M19 24 H45 M22 29 H42'
  },
  n: {
    body: 'M19 48 C18 43 23 39 28 35 Q32 31 32 27 L24 31 Q18 35 15 31 L11.5 27.5 L15 22 L24 16 L28 13.5 L26.5 6 L34 11.5 L41 9 L44.5 5 L45.5 13 C54 19 55 31 50 42 L48 48 Z',
    trim: 'M39.5 17 Q49 23 46.5 34 M15 26.5 L18 26',
    dots: [[26,20,1.9]]
  },
  b: {
    body: 'M21 47 Q25 43 26 38 L27 34 C21 32 18.5 29 20 24 C21 19 27 15 31 11 L32 9 L35 12 C39 16 45 21 45 26 C45 30 41 33 37 34 L38 39 Q39 44 43 47 L42 49 H22 Z',
    trim: 'M28 17 L35 25 M25 35 Q32 37 39 35',
    tip: [32,7.5,2.8]
  },
  q: {
    body: 'M12.5 15 L23 26 L25.5 11 L32 24 L38.5 11 L41 26 L51.5 15 L45 35 Q36 39 39 43 L43 48 H21 L25 43 Q28 39 19 35 Z',
    trim: 'M20.5 33.5 Q32 37.5 43.5 33.5 M24.5 40 Q32 42 39.5 40',
    knobs: [[12.5,14,2.5],[25.5,9.5,2.5],[38.5,9.5,2.5],[51.5,14,2.5]]
  },
  k: {
    body: 'M29 4 H35 V10 H41 V15 H35 V21 C43 15 51 20 48 27 L42 34 L39 39 L40 44 L45 48 H19 L24 44 L25 39 L22 34 L16 27 C13 20 21 15 29 21 V15 H23 V10 H29 Z',
    trim: 'M22 33 Q32 37 42 33 M25 39 Q32 42 39 39'
  }
};
const BASE = 'M20 46 Q32 43.5 44 46 L46 49 L48.5 50.5 Q50 51.5 50 54 V56 H14 V54 Q14 51.5 15.5 50.5 L18 49 Z';
const PATHS = new Map();
function path(d) {
  if (!PATHS.has(d)) PATHS.set(d, new Path2D(d));
  return PATHS.get(d);
}
function piece(ctx, code, x, y, size) {
  const g = SHAPES[code.toLowerCase()], white = code === code.toUpperCase();
  const fill = white ? '#fff8e9' : '#22243b', outline = white ? '#292b43' : '#cdd2e8';
  ctx.save();
  ctx.translate(x, y); ctx.scale(size / 64, size / 64);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.lineWidth = white ? 2 : 1.65;
  const solid = d => {ctx.fillStyle = fill; ctx.fill(path(d)); ctx.strokeStyle = outline; ctx.stroke(path(d));};
  const knob = ([cx,cy,r]) => {
    ctx.beginPath(); ctx.arc(cx,cy,r,0,Math.PI*2); ctx.fillStyle = fill; ctx.fill();
    ctx.strokeStyle = outline; ctx.stroke();
  };
  solid(g.body);
  if (g.knobs) g.knobs.forEach(knob);
  if (g.tip) knob(g.tip);
  solid(BASE);
  ctx.strokeStyle = white ? '#64617a' : '#a6aac5'; ctx.lineWidth = 1.65;
  ctx.stroke(path(g.trim)); ctx.stroke(path('M18 51.5 Q32 49.5 46 51.5'));
  if (g.dots) {
    ctx.fillStyle = white ? '#23253b' : '#e1e4f2';
    for (const [cx,cy,r] of g.dots) { ctx.beginPath(); ctx.arc(cx,cy,r,0,Math.PI*2); ctx.fill(); }
  }
  ctx.restore();
}

function text(ctx, value, x, y, size, opts = {}) {
  const {color = '#f2f1f8', weight = 500, face = SANS, align = 'left', max = W} = opts;
  ctx.fillStyle = color; ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic'; ctx.font = weight + ' ' + size + 'px ' + face;
  const measured = ctx.measureText(value).width;
  if (measured > max) ctx.font = weight + ' ' + Math.max(12, Math.floor(size * max / measured)) + 'px ' + face;
  ctx.fillText(value, x, y, max);
}
function rule(ctx, x, y, w, h, color) {ctx.fillStyle = color; ctx.fillRect(x,y,w,h);}
function ring(ctx, x, y, r, color) {
  ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x,y,r,0,2*Math.PI); ctx.fill();
}
function rounded(ctx,x,y,w,h,r,fill) {
  ctx.beginPath(); ctx.roundRect(x,y,w,h,r); ctx.fillStyle=fill; ctx.fill();
}
function boardImage(ctx, {board, last}, bx=72, by=144) {
  const step = 72, total = 576;
  ctx.strokeStyle='#545773'; ctx.lineWidth=2; ctx.strokeRect(bx-1,by-1,total+2,total+2);
  for (let i=0;i<64;i++) {
    const row = i>>3, col = i%8, x = bx+col*step, y=by+row*step;
    const light = (row+col)%2===0, sq = square(i);
    const src = sq===last?.from, dst=sq===last?.to;
    rule(ctx,x,y,step,step, src || dst ? (light ? '#ece3a0' : '#bda95c') :
      (light ? '#cbd0df' : '#69708d'));
    if (src) {
      ctx.strokeStyle='#685625'; ctx.lineWidth=2;
      ctx.beginPath(); ctx.arc(x+step/2,y+step/2,7,0,2*Math.PI); ctx.stroke();
    }
    if (dst) {
      ctx.strokeStyle='#685625'; ctx.lineWidth=2;
      const inset=3; ctx.strokeRect(x+inset,y+inset,step-2*inset,step-2*inset);
    }
    if (board.cells[i]) piece(ctx,board.cells[i],x+2,y+2,step-4);
  }
  for(let i=0;i<8;i++){
    const opts={color:'#bac0d4',align:'center',face:MONO};
    text(ctx,String(8-i),bx-24,by+i*step+43,19,opts);
    text(ctx,FILES[i],bx+i*step+step/2,by+total+28,19,opts);
  }
}

/** Responsive-page board with a fixed 640 x 640 intrinsic resolution. */
export function renderPositionBoard(canvas, options) {
  const d=readBoard(options);
  canvas.width=640; canvas.height=640;
  const ctx=canvas.getContext('2d',{alpha:false});
  if(!ctx) throw new Error('Canvas 2D is unavailable');
  rule(ctx,0,0,640,640,'#171923'); boardImage(ctx,d,42,18);
  if(typeof canvas.setAttribute==='function'){
    canvas.setAttribute('role','img'); canvas.setAttribute('aria-label',describeBoard(d));
  }
  return canvas;
}

/**
 * Draw a local PNG-ready study card on a caller-provided canvas. Supply
 * {fen,moveLabel,before,after,lastMove?:{from,to},lang?:'en'|'ru'}.
 * The board is AFTER the played move, always White at bottom. The score labels
 * are already formatted from White's perspective; this renderer never flips,
 * rounds or estimates them. All PGN headers/player names are deliberately ignored.
 * Also accepts {fenAfter,fenBefore?,san,moveNumber,color,beforeLabel,afterLabel,lang}.
 */
export function renderPositionCard(canvas, options) {
  const d=readCard(options), {t}=d;
  canvas.width=W; canvas.height=H;
  const ctx=canvas.getContext('2d',{alpha:false});
  if (!ctx) throw new Error('Canvas 2D is unavailable');
  const gradient=ctx.createLinearGradient(0,H,W,0);
  gradient.addColorStop(0,'#101119'); gradient.addColorStop(.52,'#171923'); gradient.addColorStop(1,'#20233a');
  ctx.fillStyle=gradient; ctx.fillRect(0,0,W,H);
  rule(ctx,0,0,W,5,'#929af6');
  // Header mark is a local vector, not a remote logo request.
  rounded(ctx,44,31,54,54,13,'#414767');
  piece(ctx,'N',48,33,47);
  text(ctx,'Knight Chess Helper',115,69,32,{weight:700});
  text(ctx,t.series,1148,66,19,{align:'right',face:MONO,weight:600,color:'#bdc3f6'});
  rule(ctx,44,111,1112,1,'#434659');
  boardImage(ctx,d);

  const x=710, right=1152, wide=right-x;
  rule(ctx,x,157,31,4,'#a5adff');
  text(ctx,t.played,x,205,20,{face:MONO,weight:600,color:'#bdc3f6'});
  text(ctx,d.move,x-2,297,78,{weight:700,face:MONO,max:wide});
  text(ctx,t.diagram,x,342,25,{color:'#c7c9da',max:wide});
  const turn=d.board.turn==='w'?t.white:t.black;
  ctx.font='600 17px '+SANS;
  const pillWidth=Math.ceil(ctx.measureText(turn).width)+54;
  rounded(ctx,x,368,pillWidth,39,19.5,'#313449');
  ring(ctx,x+21,387.5,7.5,'#d7dae9');
  if(d.board.turn==='b') ring(ctx,x+21,387.5,5.5,'#25283d');
  text(ctx,turn,x+38,394,17,{weight:600,color:'#eef0f7'});

  rule(ctx,x,443,wide,1,'#484b60');
  text(ctx,t.eval,x,493,29,{weight:700,max:wide});
  const scoreRow=(label,value,baseline,accent)=>{
    text(ctx,label,x,baseline,23,{color:'#d2d3e2',max:171});
    text(ctx,value,right,baseline+2,40,{align:'right',weight:700,face:MONO,
      color:accent?'#b8bfff':'#f2f1f8',max:253});
  };
  scoreRow(t.before,d.before,556,false);
  rule(ctx,x,583,wide,1,'#383b50');
  scoreRow(t.after,d.after,632,true);
  text(ctx,t.perspective,x,698,20,{color:'#c0c3d6',max:wide});

  rule(ctx,44,773,1112,1,'#434659');
  text(ctx,t.caption,48,814,21,{color:'#c7c9d9'});
  text(ctx,DOMAIN,1151,815,27,{align:'right',weight:700,color:'#d7daff'});
  if (typeof canvas.setAttribute==='function') {
    canvas.setAttribute('role','img'); canvas.setAttribute('aria-label',describe(d));
  }
  return canvas;
}

/** Called by a user-activated download button. Does not upload, open a tab or access storage. */
export async function downloadPositionCard(options) {
  const canvas=renderPositionCard(document.createElement('canvas'),options);
  const blob=await new Promise((resolve,reject) => canvas.toBlob(b => b && b.size ?
    resolve(b) : reject(new Error('PNG export is unavailable')),'image/png'));
  const url=URL.createObjectURL(blob);
  const link=document.createElement('a');
  try {
    link.href=url; link.download='knight-chess-position.png'; link.hidden=true;
    document.body.append(link); link.click();
  } finally {
    link.remove();
    // Let browsers which start the transfer on a later task finish consuming
    // the object URL. The URL is also scoped to this page's lifetime.
    setTimeout(() => URL.revokeObjectURL(url),30_000);
  }
}

import { MAX_BYTES, SAMPLE_PGN } from './review-core.mjs';
import { renderPositionBoard, downloadPositionCard } from './position-card.mjs';

const $ = id => document.getElementById(id);
const copy = {
  en: {
    skip:'Skip to review', product:'Study room', kicker:'Knight / Post-game review', title:'Where did the game turn?',
    lead:'Paste a finished chess game. Stockfish finds up to three moves that changed its evaluation the most, right in your browser.',
    game:'Your game', entryHint:'Paste the PGN from one completed game or open a .pgn file.', label:'Game notation (PGN)',
    sample:'Use a sample game', restore:'Restore previous input', file:'Open .pgn file', analyze:'Find turning points', cancel:'Stop',
    limits:'Standard chess · one game · up to 120 full moves and 96 KiB.', privacy:'Your PGN stays on this device. No uploads, accounts or installation.',
    positions:'Positions checked', position:'The position', previewKicker:'Sample position', previewCopy:'A knight takes on e5. Review the sample to see what happened next, or use your own PGN.',
    previewBadge:'Example', before:'Before', after:'After', beforeEval:'Before move', afterEval:'After move',
    download:'↓ Download post-move card', moments:'Turning points', scale:'All scores are from White’s perspective: + favours White, − favours Black. M means forced mate; 1–0, 0–1 or ½–½ marks a terminal position.',
    starPrompt:'Did this help you study?', star:'☆ Star Knight on GitHub', methodTitle:'How are turning points picked?',
    method:'Stockfish 19 Lite searches each position for up to depth 11 or 6,500 nodes. The review ranks the size of the change, giving more weight to swings in close positions. It is a quick second opinion, not a deep engine verdict or a rating. Comments and side variations are not evaluated. This tool is for finished games only.',
    back:'← Knight Chess Helper', licenses:'Licenses', engineSource:'Stockfish source + network',
    empty:'Paste one finished game first, or load the sample.', size:'This PGN exceeds 96 KiB. Export one game without comments or variations and try again.',
    unfinished:'This tool reviews finished games only. Import a PGN ending in 1-0, 0-1 or 1/2-1/2; an ongoing game (*) cannot be reviewed.',
    mismatch:'The result does not match the game record. Check the Result tag, final marker and board position.',
    invalid:'Could not replay this as one legal PGN. Check the moves and include only one game.', nomoves:'The PGN contains no moves.',
    setup:'The starting position is invalid. Check the FEN and SetUp tags.', variant:'Only standard chess is supported, not variants such as Chess960.',
    length:'This quick review supports up to 240 half-moves (120 full moves). The PGN was not truncated or analyzed.',
    engine:'The local engine could not run. Try reloading in a current browser with WebAssembly enabled.',
    timeout:'The time limit was reached; no partial verdict was kept. Try a shorter game or a faster device.',
    unsupported:'This browser needs Web Workers and WebAssembly to run the engine.', fileread:'The file could not be read. You can paste the PGN instead.',
    canceled:'Review stopped. Your PGN is still here.', reading:'Checking the game…', loading:'Loading local Stockfish…', sampleReady:'Sample loaded. Select “Find turning points” to start.',
    restored:'Your previous input is back.', fileReady:'Game loaded. Select “Find turning points” to start.', done:'Review complete.',
    progress:(d,t)=>d+' / '+t+' positions', summary:(n,r)=>'Analyzed '+n+' half-moves · Recorded result: '+r+'. Select a move to inspect its board.',
    rank:n=>'Swing '+n, chapter:n=>'Turning point '+n, beforeTag:'Before the move', afterTag:'After the move',
    whiteGain:'The evaluation shifted toward White.', blackGain:'The evaluation shifted toward Black.', steady:'The quick evaluation changed little.',
    sameBest:'Stockfish also chose this move.', otherBest:m=>'Stockfish preferred '+m+' before the move.',
    downloading:'Preparing PNG…', saved:'PNG download started.', saveError:'Could not export this position as a PNG.',
    choose:m=>'Show position for '+m, frames:'Board position', titleTag:'Game review · Knight Chess Helper'
  },
  ru: {
    skip:'К разбору', product:'Разбор партий', kicker:'Knight / После партии', title:'Где изменилась оценка партии?',
    lead:'Вставь завершённую партию. Stockfish прямо в браузере найдёт до трёх ходов с самым большим изменением оценки.',
    game:'Твоя партия', entryHint:'Вставь PGN одной завершённой партии или открой файл .pgn.', label:'Запись партии (PGN)',
    sample:'Вставить пример', restore:'Вернуть прежний текст', file:'Открыть файл .pgn', analyze:'Найти ключевые ходы', cancel:'Остановить',
    limits:'Классические шахматы · одна партия · до 120 полных ходов и 96 КиБ.', privacy:'PGN остаётся на устройстве. Без отправки на сервер, регистрации и установки.',
    positions:'Проверено позиций', position:'Позиция', previewKicker:'Пример позиции', previewCopy:'Конь берёт на e5. Разбери пример, чтобы увидеть продолжение, или вставь свою партию.',
    previewBadge:'Пример', before:'До', after:'После', beforeEval:'До хода', afterEval:'После хода',
    download:'↓ Карточка после хода', moments:'Ключевые ходы', scale:'Оценки даны с точки зрения белых: + в пользу белых, − в пользу чёрных. M означает форсированный мат, а 1–0, 0–1 и ½–½ обозначают мат или ничейную позицию на доске.',
    starPrompt:'Разбор оказался полезным?', star:'☆ Поставить звезду на GitHub', methodTitle:'Как выбраны ключевые ходы?',
    method:'Для каждой позиции Stockfish 19 Lite ищет не глубже 11 полуходов и не более чем примерно на 6 500 узлах. Сравниваем величину изменения оценки: в равной позиции сдвиг весит больше, чем в уже выигранной. Это быстрый разбор, а не окончательный вердикт или рейтинг. Комментарии и побочные варианты не анализируются. Только для завершённых партий.',
    back:'← Knight Chess Helper', licenses:'Лицензии', engineSource:'Исходники и сеть Stockfish',
    empty:'Сначала вставь завершённую партию или загрузи пример.', size:'PGN больше 96 КиБ. Экспортируй одну партию без комментариев и вариантов.',
    unfinished:'Можно разобрать только завершённую партию. Нужен PGN с результатом 1-0, 0-1 или 1/2-1/2 в конце. Незаконченную партию (*) разобрать нельзя.',
    mismatch:'Результат не совпадает с записью партии. Проверь тег Result, итоговую пометку и позицию на доске.',
    invalid:'Не удалось воспроизвести ходы. Проверь запись и оставь в PGN только одну партию.', nomoves:'В PGN нет ходов.',
    setup:'Некорректная начальная позиция. Проверь теги FEN и SetUp.', variant:'Поддерживаются только классические шахматы, без Chess960 и других вариантов.',
    length:'Быстрый разбор рассчитан на 240 полуходов (120 полных ходов). Партия не обрезана и не проанализирована.',
    engine:'Локальный движок не запустился. Обнови страницу в современном браузере с поддержкой WebAssembly.',
    timeout:'Время разбора истекло. Частичный результат не сохранён. Попробуй более короткую партию или более быстрое устройство.',
    unsupported:'Для запуска движка нужны Web Workers и WebAssembly.', fileread:'Не удалось прочитать файл. Можно вставить PGN текстом.',
    canceled:'Разбор остановлен. PGN остался в поле.', reading:'Проверяем партию…', loading:'Загружаем локальный Stockfish…', sampleReady:'Пример загружен. Нажми «Найти ключевые ходы», чтобы начать.',
    restored:'Прежний текст восстановлен.', fileReady:'Партия загружена. Нажми «Найти ключевые ходы», чтобы начать.', done:'Разбор завершён.',
    progress:(d,t)=>'Позиций: '+d+' / '+t, summary:(n,r)=>'Проверено полуходов: '+n+'. Результат партии: '+r+'. Выбери ход, чтобы увидеть позицию.',
    rank:n=>'Сдвиг '+n, chapter:n=>'Ключевой ход '+n, beforeTag:'До хода', afterTag:'После хода',
    whiteGain:'Оценка изменилась в пользу белых.', blackGain:'Оценка изменилась в пользу чёрных.', steady:'Быстрая оценка почти не изменилась.',
    sameBest:'Stockfish тоже выбрал этот ход.', otherBest:m=>'До хода Stockfish предпочитал '+m+'.',
    downloading:'Готовим PNG…', saved:'Загрузка PNG началась.', saveError:'Не удалось сохранить позицию в PNG.',
    choose:m=>'Показать позицию для '+m, frames:'Положение на доске', titleTag:'Разбор партии · Knight Chess Helper'
  }
};
let lang = 'en';
try { const stored=localStorage.getItem('knight-lang'); lang=['en','ru'].includes(stored)?stored:(navigator.language||'').startsWith('ru')?'ru':'en'; } catch { lang=(navigator.language||'').startsWith('ru')?'ru':'en'; }
const tr = (k,...args) => typeof copy[lang][k] === 'function' ? copy[lang][k](...args) : copy[lang][k];
const set = (id, value) => { $(id).textContent = value; };
const example = {fen:'rn1qkbnr/ppp2p1p/3p2p1/4N3/2B1P1b1/2N5/PPPP1PPP/R1BQK2R b KQkq - 0 5',lastMove:{from:'f3',to:'e5'}};
let job = null, result = null, frame = 'after', selected = 0, backup = null, fileRequest = 0;
let message = '', isError = false, cardMessage = '', progress = null, timer = null, deadline = null;
const move = () => result?.moments[selected];
function status(key='', error=false) {
  message=key; isError=error; set('status', key ? tr(key) : ''); $('status').classList.toggle('error', error);
  $('pgn').setAttribute('aria-invalid', String(error && ['empty','size','unfinished','mismatch','invalid','nomoves','setup','variant','length'].includes(key)));
}
function renderBoardView() {
  const m=move(), finished=!!m;
  for (const id of ['scores','frames','download']) $(id).hidden=!finished;
  $('results').hidden=!finished;
  set('position-title',m?.moveLabel || '5. Nxe5');
  set('board-mark',m ? tr(frame==='before'?'beforeTag':'afterTag') : tr('previewBadge'));
  set('position-kicker',m ? tr('chapter',m.rank) : tr('previewKicker'));
  set('position-description',m ? tr(Math.abs(m.change)<0.015 ? 'steady' : m.change>0 ? 'whiteGain':'blackGain') : tr('previewCopy'));
  set('candidate',!m?.candidate ? '' : m.candidate===m.san ? tr('sameBest') : tr('otherBest',m.candidate));
  $('candidate').hidden=!m?.candidate;
  $('download-status').textContent=cardMessage?tr(cardMessage):'';
  if(m) {
    set('score-before',m.beforeLabel); set('score-after',m.afterLabel);
    $('before').setAttribute('aria-pressed',String(frame==='before')); $('after').setAttribute('aria-pressed',String(frame==='after'));
    set('results-summary',tr('summary',result.plies,result.result));
  }
  const opts=m?{fen:frame==='before'?m.fenBefore:m.fenAfter,lastMove:frame==='after'?m.lastMove:undefined,lang}:{...example,lang};
  renderPositionBoard($('board'),opts);
}
function renderList() {
  const list=$('moment-list'); list.replaceChildren();
  if(!result) return;
  for (const [i,m] of result.moments.entries()) {
    const btn=document.createElement('button'); btn.type='button'; btn.className='moment-btn';
    btn.setAttribute('aria-pressed',String(i===selected)); btn.setAttribute('aria-controls','board-detail');
    btn.setAttribute('aria-label',tr('choose',m.moveLabel)+': '+m.beforeLabel+' → '+m.afterLabel);
    const rank=document.createElement('small'), name=document.createElement('strong'), values=document.createElement('span');
    rank.textContent='#'+m.rank; name.textContent=m.moveLabel; values.textContent=m.beforeLabel+' → '+m.afterLabel;
    btn.append(rank,name,values); list.append(btn);
    btn.addEventListener('click',()=>{
      selected=i;frame='after';cardMessage='';
      for(const [j,other] of Array.from(list.children).entries()) other.setAttribute('aria-pressed',String(i===j));
      renderBoardView();
      const bounds=$('board').getBoundingClientRect(); if(bounds.top<0||bounds.bottom>window.innerHeight) $('board-heading').scrollIntoView({block:'start'});
    });
  }
}
function refreshLanguage() {
  document.documentElement.lang=lang; document.title=tr('titleTag');
  for(const el of document.querySelectorAll('[data-t]')) el.textContent=tr(el.dataset.t);
  $('lang').setAttribute('aria-label',lang==='en'?'Переключить на русский язык':'Switch to English');
  $('frames').setAttribute('aria-label',tr('frames')); set('sample',tr(backup===null?'sample':'restore'));
  status(message,isError); if(progress) set('progress-label',tr('progress',progress.done,progress.total));
  renderList(); renderBoardView();
}
function resetResults() { result=null; selected=0; frame='after';cardMessage='';renderList();renderBoardView(); }
function lock(on) {
  $('pgn').readOnly=on;
  for(const id of ['sample','open','analyze']) $(id).disabled=on;
  $('cancel').hidden=!on; $('work').hidden=!on;
}
function stop() {
  clearTimeout(timer);clearTimeout(deadline);
  if(job) job.terminate(); job=null;progress=null;lock(false);
}
function timeoutAfter(ms) {
  clearTimeout(timer);timer=setTimeout(()=>{if(job){stop();status('timeout',true);}},ms);
}
function start() {
  if(job)return;
  fileRequest++;
  const pgn=$('pgn').value;
  if(!pgn.trim()) {status('empty',true);$('pgn').focus();return;}
  if(pgn.length>MAX_BYTES||new TextEncoder().encode(pgn).length>MAX_BYTES){status('size',true);return;}
  if(typeof Worker==='undefined'||typeof WebAssembly==='undefined'){status('unsupported',true);return;}
  resetResults(); lock(true); $('progress').removeAttribute('value');set('progress-label',tr('positions'));status('reading');
  let active;
  try {active=new Worker(new URL('./review-worker.mjs',import.meta.url),{type:'module'});job=active;} catch {stop();status('engine',true);return;}
  timeoutAfter(8000);
  deadline=setTimeout(()=>{if(job===active){stop();status('timeout',true);}},180000);
  active.onmessage=({data})=>{
    if(job!==active)return;
    if(data.type==='loading'){timeoutAfter(30000);status('loading');return;}
    if(data.type==='progress'){
      timeoutAfter(15000);progress=data;$('progress').max=data.total;$('progress').value=data.done;
      set('progress-label',tr('progress',data.done,data.total));if(message==='loading')status();return;
    }
    if(data.type==='error'){stop();status(Object.hasOwn(copy[lang],data.code)?data.code:'engine',true);return;}
    if(data.type==='result'){
      stop();result=data;selected=0;frame='after';renderList();renderBoardView();status('done');$('results-heading').focus();
    }
  };
  active.onerror=e=>{e.preventDefault();if(job===active){stop();status('engine',true);}};
  active.onmessageerror=()=>{if(job===active){stop();status('engine',true);}};
  active.postMessage({pgn});
}
$('analyze').addEventListener('click',start);
$('cancel').addEventListener('click',()=>{stop();status('canceled');$('analyze').focus();});
$('pgn').addEventListener('input',()=>{fileRequest++;if(result)resetResults();status();});
$('sample').addEventListener('click',()=>{
  fileRequest++;
  if(backup===null){backup=$('pgn').value;$('pgn').value=SAMPLE_PGN;status('sampleReady');}
  else {$('pgn').value=backup;backup=null;status('restored');}
  resetResults();set('sample',tr(backup===null?'sample':'restore'));
});
$('open').addEventListener('click',()=>$('file').click());
$('file').addEventListener('change',async()=>{
  const token=++fileRequest, f=$('file').files[0];$('file').value='';
  if(!f)return;if(f.size>MAX_BYTES){status('size',true);return;}
  try {
    const data=await f.text();if(token!==fileRequest||job)return;
    $('pgn').value=data;backup=null;set('sample',tr('sample'));resetResults();status('fileReady');
  }catch{if(token===fileRequest)status('fileread',true);}
});
$('lang').addEventListener('click',()=>{lang=lang==='en'?'ru':'en';try{localStorage.setItem('knight-lang',lang);}catch{}refreshLanguage();});
for(const f of ['before','after']) $(f).addEventListener('click',()=>{frame=f;cardMessage='';renderBoardView();});
$('download').addEventListener('click',async()=>{
  const m=move();if(!m)return;
  const btn=$('download');btn.disabled=true;cardMessage='downloading';set('download-status',tr(cardMessage));
  try {await downloadPositionCard({fen:m.fenAfter, moveLabel:m.moveLabel, before:m.beforeLabel, after:m.afterLabel, lastMove:m.lastMove, lang});if(move()===m)cardMessage='saved';}
  catch {if(move()===m)cardMessage='saveError';}
  finally {btn.disabled=false;set('download-status',cardMessage?tr(cardMessage):'');}
});
window.addEventListener('pagehide',()=>{if(job){stop();status('canceled');}});
refreshLanguage();

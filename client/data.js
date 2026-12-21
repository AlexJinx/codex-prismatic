// State belongs to this application. Old settings are import-only.
const storageKey = 'auren.desktop.v1';
const navChoices = { dot: 'dot', space: '资料空间', skills: '插件', more: '更多', skydive: 'Skydive（左下角）' };
const initialModels = ['GPT-6.3 Astra','GPT-6.2 Astra','GPT-6.2 Sol','GPT-6.1 Terra',
  'GPT-6.1 Sol','GPT-6 Astra','GPT-6 Sol','GPT-6 Luna','GPT-5.6 Luna'];
const modelName = s => typeof s === 'string' && /^(?:gpt-|o[1-9])[\w. -]{1,70}$/i.test(s);
const tidy = (s, limit=48) => typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f]/g,'').trim().slice(0,limit) : '';
const slug = name => name.toLowerCase().replace(/\s+/g,'-');
function normalize(raw={}) {
  const models = Object.create(null);
  for (const [name, item] of Object.entries(raw?.models ?? {}).slice(0,150)) {
    if (modelName(name) && item && typeof item === 'object')
      models[name] = {alias:tidy(item.alias), hidden:item.hidden===true};
  }
  return {
    models,
    nav: Object.keys(navChoices).filter(k=>Array.isArray(raw?.nav) && raw.nav.includes(k)),
    hideProfile: raw?.hideProfile !== false,
    brand: tidy(raw?.brand,24) || 'Auren',
    hint: tidy(raw?.hint,48) || '和 Auren 一起工作',
    ring: raw?.ring !== false, stats: raw?.stats !== false,
    latest: raw?.latest === true
  };
}
function readSetting(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function storedJSON(key) {
  try { return JSON.parse(readSetting(key)); } catch { return null; }
}
function readPrefs() {
  const saved=storedJSON(storageKey);
  if (saved && typeof saved==='object') return normalize(saved);
  // Read-only bridge for installations predating the rename.
  const previousKey='herness.desktop.v1';
  const previous=storedJSON(previousKey);
  if(previous && typeof previous==='object' && !Array.isArray(previous)){
    const oldName=previousKey.split('.')[0];
    const oldTitle=new RegExp('\\b(?:(?:Prism|Codex|DeepSeek)\\s*[·-]?\\s*)?'+oldName+'\\b','gi');
    // Keep custom wording around an old product name.
    previous.brand=tidy(previous.brand,24).replace(oldTitle,'Auren');
    previous.hint=tidy(previous.hint).replace(oldTitle,'Auren');
    if (previous.hint==='和 Prism 一起工作')delete previous.hint;
    const converted=normalize(previous);
    try { localStorage.setItem(storageKey,JSON.stringify(converted)); } catch {}
    return converted;
  }
  return normalize({
    nav:storedJSON('codex-prism.sidebar-visible.v1'),
    hideProfile:readSetting('codex-prism.hide-sidebar-profile')!=='0',
    models:storedJSON('codex-prism.model-aliases.v1') ?? {
      'GPT-6.3 Astra':{alias:'DeepSeek V4.1-Flash',hidden:false}
    }
  });
}
const pct = v => v==null ? '—' : (Math.round(v*10)/10)+'%';
function percentOf(label) {
  const v = /(\d{1,3}(?:[.,]\d+)?)\s*[%％]/.exec(label || '');
  if (!v || Number(v[1].replace(',','.'))>100) return null;
  return Number(v[1].replace(',','.'));
}
const count = n => Number.isSafeInteger(n) && n>=0;
function cacheRatio(c) {
  if (!count(c?.inputTokens) || !c.inputTokens || !count(c.cachedInputTokens) ||
      c.cachedInputTokens>c.inputTokens) return null;
  return 100*c.cachedInputTokens/c.inputTokens;
}
function ratioHint(group) {
  const ratio=cacheRatio(group);
  if(ratio==null)return '—';
  return pct(ratio)+'  ('+group.cachedInputTokens.toLocaleString('en-US')+' / '+group.inputTokens.toLocaleString('en-US')+')';
}
// A cumulative counter delta never includes output from a different turn.
function sampleCounters(previous, turn, usage, now) {
  const n=usage?.total?.outputTokens;
  const next={ turn, output:n, since:now, tps:null,
    session:cacheRatio(usage?.total), latest:cacheRatio(usage?.last),
    sessionHint:ratioHint(usage?.total),latestHint:ratioHint(usage?.last) };
  if (previous?.turn!==turn || !count(previous.output) || !count(n) || n<previous.output) return next;
  const dt=now-previous.since;
  if (n===previous.output || dt<250) {
    next.output=previous.output; next.since=previous.since; next.tps=previous.tps;
  } else next.tps=1000*(n-previous.output)/dt;
  return next;
}

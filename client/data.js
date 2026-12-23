// State belongs to this application. Old settings are import-only.
const productName = 'Prismatic';
const storageKey = 'prismatic.desktop.v1';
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
    brand: tidy(raw?.brand,24) || productName,
    hint: tidy(raw?.hint,48) || '和 '+productName+' 一起工作',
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
function settingsObject(key) {
  const value=storedJSON(key);
  return value && typeof value==='object' && !Array.isArray(value) ? value : null;
}
function importPrefs(previous) {
  const converted=normalize(previous);
  try { localStorage.setItem(storageKey,JSON.stringify(converted)); } catch {}
  return converted;
}
function readPrefs() {
  const saved=settingsObject(storageKey);
  if (saved) return normalize(saved);
  // Only upgrade the two former defaults. User labels and aliases can contain any name.
  const auren=settingsObject('auren.desktop.v1');
  if(auren){
    if(tidy(auren.brand,24)==='Auren')delete auren.brand;
    if(tidy(auren.hint)==='和 Auren 一起工作')delete auren.hint;
    return importPrefs(auren);
  }
  // Older installations may have skipped the preceding release.
  const previousKey='herness.desktop.v1';
  const previous=settingsObject(previousKey);
  if(previous){
    const oldName=previousKey.split('.')[0];
    const oldTitle=new RegExp('\\b(?:(?:Prism|Codex|DeepSeek)\\s*[·-]?\\s*)?'+oldName+'\\b','gi');
    // Keep custom wording around an old product name.
    previous.brand=tidy(previous.brand,24).replace(oldTitle,productName);
    previous.hint=tidy(previous.hint).replace(oldTitle,productName);
    if (previous.hint==='和 Prism 一起工作')delete previous.hint;
    return importPrefs(previous);
  }
  // Some installations used the original defaults without saving an intermediate profile.
  const nav=storedJSON('codex-prism.sidebar-visible.v1');
  const privacy=readSetting('codex-prism.hide-sidebar-profile');
  const models=settingsObject('codex-prism.model-aliases.v1');
  const initial={nav,hideProfile:privacy!=='0',
    models:models ?? {'GPT-6.3 Astra':{alias:'DeepSeek V4.1-Flash',hidden:false}}};
  return Array.isArray(nav) || privacy!==null || models ? importPrefs(initial) : normalize(initial);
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

// One instance per desktop window. No server, intervals or animation loop.
const key = Symbol.for('prismatic.desktop');
if (window[key]) return 'existing';
if (document.getElementById('codex-prism-dock-host') || window.__codexPrismInstance) return 'conflict';
const root = document.getElementById('root');
if (!root?.childElementCount || !document.body || document.readyState==='loading') return 'pending';
// A settings panel can contain uncommitted changes. Defer the upgrade while it is open.
const previousInstance = Symbol.for('auren.desktop');
if(window[previousInstance]){
  const panel=document.getElementById('auren-desktop')?.shadowRoot?.getElementById('sheet');
  if(!panel?.hidden || typeof window[previousInstance].dispose!=='function')return 'previous-open';
}
const lifetime = new AbortController();
const cleanups = [];
function listen(node,type,fn,options={}) {
  node?.addEventListener(type,fn,{...options,signal:lifetime.signal});
}
function element(tag, cls='', text='') {
  const e=document.createElement(tag);
  if (cls) e.className=cls;
  if (text) e.textContent=text;
  return e;
}
function button(label,fn,cls='') {
  const b=element('button',cls,label);
  b.type='button'; b.onclick=fn; return b;
}
function put(node,text) { if (node.textContent!==text) node.textContent=text; }
function mark(node, name, value) {
  if (value===null || value===undefined || value===false) node.removeAttribute(name);
  else if (node.getAttribute(name)!==String(value)) node.setAttribute(name,value);
}
const cssText=s=>'"'+CSS.escape(s)+'"';
const css = new CSSStyleSheet();
const knownModels = new Set(initialModels);
let prefs=readPrefs();
let live=true;
const anchor=element('div');
anchor.id='prismatic-desktop';
const shadow=anchor.attachShadow({mode:'open'});
const uiStyle=new CSSStyleSheet();
uiStyle.replaceSync(PANEL_STYLE);
shadow.adoptedStyleSheets=[uiStyle];
const onRemove=fn=>cleanups.push(fn);
function dispose() {
  if (!live) return;
  live=false;
  lifetime.abort();
  for (const fn of cleanups.reverse()) { try { fn(); } catch {} }
  anchor.remove();
  document.adoptedStyleSheets=document.adoptedStyleSheets.filter(s=>s!==css);
  if(window[key]?.dispose===dispose){
    if(window[previousInstance]===window[key])delete window[previousInstance];
    delete window[key];
  }
}

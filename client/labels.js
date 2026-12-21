const primary='[data-sidebar-primary-navigation]';
const side='#app-shell-sidebar';
const picker='button[data-composer-navigation-target="reasoning"]';
const profile=':is([aria-label="打开个人资料菜单"],[aria-label="Open profile menu"])';
function labelRules() {
  const brand='#root button[aria-haspopup=menu]:is([aria-label$="：Codex"],[aria-label$=": Codex"]):has(>span:only-child>svg)';
  const rules=[
    // Only style specific host controls, never message text, pasted code or editor content.
    brand+' {visibility:hidden;pointer-events:none!important;min-width:0}',
    brand+' > span{display:none!important}',
    brand+'::before{content:'+cssText(prefs.brand)+'!important;visibility:visible;pointer-events:none!important;position:static!important;color:inherit;opacity:1;background:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:16px;font-weight:600;line-height:24px}',
    '#root .ProseMirror[contenteditable=true]>p.placeholder:is([data-placeholder="和 Codex 一起工作"],[data-placeholder="和 ChatGPT 一起工作"],[data-placeholder="随心输入"],[data-placeholder="Ask Codex anything"],[data-placeholder="Ask anything"])::before {content:'+cssText(prefs.hint)+' / ""!important}',
    '[data-hn-off], [data-hn-suppress]{display:none!important}',
    '[role=menu] [data-hn-label]{font-size:0!important}',
    '[role=menu] [data-hn-label]::before{content:attr(data-hn-label);font-size:12px;color:inherit}',
    '[data-hn-week]{visibility:hidden!important}'
  ];
  if(prefs.hideProfile) rules.push(side+' button'+profile+'{display:none!important}');
  if(!prefs.nav.includes('skydive')) rules.push(side+' button[data-skydive-launcher=true]{display:none!important}');
  for(const name of Object.keys(prefs.models)) {
    const alias=prefs.models[name].alias;
    if(!alias)continue;
    const sel='#root '+picker+':has([data-model-selection-label='+cssText(slug(name))+']):has(>span)';
    rules.push(sel+'>span{display:none!important}',sel+'::before{content:'+cssText(alias)+'!important;position:static!important;opacity:1;background:none;color:inherit;display:block;overflow:hidden;white-space:nowrap;max-width:min(13em,30vw);text-overflow:ellipsis}');
  }
  css.replaceSync(rules.join('\n'));
}
function updateNavigation() {
  const bar=root.querySelector(primary);
  if(!bar)return;
  for(const child of bar.querySelectorAll('[data-sidebar-nav-list] > *')) {
    const first=child.matches('button,a') ? child : child.querySelector('button,a');
    const key=first?.getAttribute('data-sidebar-destination')?.split(':');
    let id=key?.[0]==='builtin' && ['space','skills'].includes(key[1]) ? key[1] : '';
    if(!id && first?.matches('[aria-haspopup=menu]') && /^(更多|More)$/i.test(first.textContent.trim())) id='more';
    mark(child,'data-hn-off',id && !prefs.nav.includes(id) ? id : null);
    for(const dot of child.querySelectorAll('[data-sidebar-destination^="builtin:orbit:"]')) {
      const target=dot.closest('[role=listitem]') || dot;
      mark(target,'data-hn-off',!prefs.nav.includes('dot') && dot.textContent.trim()==='dot' ? 'dot' : null);
    }
  }
}
const menuSelector='[role="menu"][aria-labelledby]';
function updateMenu(menu) {
  const source=document.getElementById(menu.getAttribute('aria-labelledby'));
  if (!root.contains(source))return;
  const role=source?.dataset.composerNavigationTarget;
  if(role==='permissions') {
    const title=menu.querySelector(':scope > div:first-child > div > span:first-child');
    if(title) mark(title,'data-hn-label',/^应如何批准 (ChatGPT|Codex) 操作[？?]$/.test(title.textContent.trim())?'应如何批准操作？':null);
  }
  if(role!=='reasoning')return;
  for(const span of menu.querySelectorAll('[data-model-selection-label] span,[role=menuitemradio] span,[data-hn-label]')) {
    if(span.childElementCount)continue;
    const name=span.textContent.trim();
    const pref=prefs.models[name];
    mark(span,'data-hn-label',pref?.alias || null);
    if (!modelName(name))continue;
    knownModels.add(name);
    const row=span.closest('[role=menuitemradio]');
    if(row)mark(row,'data-hn-suppress',!pref || pref.hidden ? '1' : null);
  }
}
// Menu roots are short-lived. No document-wide attribute or text observer.
const menuWatch=new MutationObserver(()=>{ if(openMenu?.isConnected)updateMenu(openMenu); });
let openMenu=null;
function findMenu() {
  const menu=Array.from(document.querySelectorAll('[role="menu"][aria-labelledby][data-state="open"]'))
    .find(n=>['permissions','reasoning'].includes(document.getElementById(n.getAttribute('aria-labelledby'))?.dataset.composerNavigationTarget));
  if (menu!==openMenu) {
    menuWatch.disconnect();
    openMenu=menu;
    if(menu) menuWatch.observe(menu,{subtree:true,childList:true,characterData:true,
      attributes:true,attributeFilter:['data-model-picker-view','aria-labelledby']});
  }
  if(menu)updateMenu(menu);
}
let menuFrame=0;
function queueMenu() {
  if (!menuFrame)menuFrame=requestAnimationFrame(()=>{menuFrame=0;findMenu();});
}
function menuEvent(e) {
  if (e.target.closest?.(menuSelector+',button[data-composer-navigation-target]'))queueMenu();
}
listen(document,'focusin',menuEvent,{capture:true});
listen(document,'pointerdown',menuEvent,{capture:true,passive:true});
listen(document,'keydown',e=>{if(['Enter',' ','ArrowDown','ArrowUp','Escape'].includes(e.key))menuEvent(e);},{capture:true});
const portals=new MutationObserver(queueMenu);
function bindPortals(){
  portals.disconnect();
  for(const node of document.querySelectorAll('body > .contents:not(#root)')){
    if(node.contains(root))continue;
    portals.observe(node,{childList:true,subtree:true});
  }
}
const topWatch=new MutationObserver(changes=>{
  if(openMenu && !openMenu.isConnected) { menuWatch.disconnect(); openMenu=null; }
  for(const r of changes)for(const group of [r.addedNodes,r.removedNodes])for(const n of group){
    if(n.id==='codex-prism-dock-host'){dispose();return;}
    if(n.nodeType!==1 || !n.matches('.contents,[data-radix-popper-content-wrapper],[role=menu]'))continue;
    bindPortals();queueMenu();return;
  }
});
onRemove(()=>{
  portals.disconnect();topWatch.disconnect();menuWatch.disconnect();cancelAnimationFrame(menuFrame);
  for(const a of ['data-hn-label','data-hn-off','data-hn-suppress','data-hn-week'])
    document.querySelectorAll('['+a+']').forEach(n=>n.removeAttribute(a));
});

// Title tools and a single compact readout. Read the host's public labels and
// numeric token notifications only. Nothing is sent back to the application.
const weekSelector='button[aria-haspopup="menu"]:is([aria-label="用量"],[aria-label="Usage"])';
const boxSelector='[data-composer-surface-variant]';
const gaugeSelector='[aria-label^="上下文用量"],[aria-label^="Context usage" i],[data-context-usage]';
const selectedSelector='[data-app-action-sidebar-thread-selected=true][data-app-action-sidebar-thread-id]';
let weekly=null, editor=null, gauge=null, model=null, sample=null, owner=null;
let pendingLayout=0;
let reportedWeek=null, weekExpiry=0;
function placeDock() {
  const controls=navigator.windowControlsOverlay;
  const rect=controls?.visible && controls.getTitlebarAreaRect();
  const gap=rect ? innerWidth-rect.right : parseFloat(getComputedStyle(root).getPropertyValue('--spacing-token-safe-header-right'))||138;
  const h=rect?.height||36;
  dock.style.right=Math.max(gap+3,4)+'px';
  dock.style.top=Math.max(0,(rect?.top||0)+(h-30)/2)+'px';
  anchor.style.setProperty('--dock-y',((rect?.top||0)+h+6)+'px');
  dock.hidden=innerWidth<390;
  updateWeek();
}
function showQuota() {
  if (!weekly?.isConnected) return;
  // Mirror the native menu trigger, not its contents.
  weekly.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:0,pointerType:'mouse'}));
}
// Keep at most one reading in this window, independent of the chat and stats bar.
function setWeek(snapshot){
  if(snapshot?.left===reportedWeek?.left && snapshot?.expires===reportedWeek?.expires)return;
  clearTimeout(weekExpiry);
  reportedWeek=snapshot;
  if(snapshot)weekExpiry=setTimeout(()=>setWeek(null),Math.max(0,snapshot.expires-Date.now()));
  updateWeek();
}
function updateWeek(){
  const native=weekly?.isConnected ? weeklyLabel(weekly.getAttribute('aria-description')) : null;
  const amount=native ?? (reportedWeek?.expires>Date.now() ? reportedWeek.left : null);
  const enabled=prefs.ring && !dock.hidden;
  meterButton.hidden=!enabled;
  if(weekly)mark(weekly,'data-hn-week',enabled && native!==null?'1':null);
  if(!enabled)return;
  mark(meterButton,'aria-disabled',weekly?.isConnected?null:'true');
  mark(ring,'data-pending',amount===null?'1':null);
  meterButton.title=pct(amount);
  meterButton.setAttribute('aria-label',amount===null?'等待周额度数据':'周额度剩余 '+pct(amount));
  if(amount===null)ring.style.removeProperty('--left');
  else ring.style.setProperty('--left',amount+'%');
}
const weekWatch=new MutationObserver(updateWeek);
function bindWeek(){
  const next=root.querySelector(side+' '+weekSelector) || root.querySelector(weekSelector);
  if(weekly!==next){
    weekWatch.disconnect();
    if(weekly)weekly.removeAttribute('data-hn-week');
    weekly=next;
    if(weekly)weekWatch.observe(weekly,{attributes:true,attributeFilter:['aria-description']});
  }
  updateWeek();
}
const badge=element('div');
badge.id='prismatic-metrics';
badge.setAttribute('role','group');badge.setAttribute('aria-label','用量统计');
const badgeUI=badge.attachShadow({mode:'open'});
const badgeCSS=new CSSStyleSheet();
badgeCSS.replaceSync(BAR_STYLE);
badgeUI.adoptedStyleSheets=[badgeCSS];
const rail=element('div','rail');
const cache=element('span'), speed=element('span'), context=element('span','context');
const cacheNumber=element('b'), speedNumber=element('b'), ctxNumber=element('b');
cache.append('缓存 ',cacheNumber);speed.append(speedNumber,' TPS');context.append('上下文 ',ctxNumber);
speed.title='最近两次有效用量回报间的平均输出速度，含等待时间';
context.title='当前上下文用量';rail.append(cache,speed,context);badgeUI.append(rail);
function darkMode(){
  const theme=document.documentElement.dataset.theme;
  const dark=theme ? theme==='dark' : matchMedia('(prefers-color-scheme:dark)').matches;
  for (const host of [anchor,badge])host.toggleAttribute('data-dark',dark);
}
function drawStats(){
  const amount=percentOf(gauge?.getAttribute('aria-label') || gauge?.dataset.contextUsage);
  const t=sample?.tps;
  put(cacheNumber,pct(prefs.latest?sample?.latest:sample?.session));
  put(speedNumber,t==null?'—':t<0.1?'<0.1':t.toFixed(t>=100?0:1));
  put(ctxNumber,pct(amount));
  cache.title='已缓存 / 输入 Token\n会话累计 '+(sample?.sessionHint||'—')+'\n最近请求 '+(sample?.latestHint||'—');
  context.style.setProperty('--level', (amount??0)+'%');
  context.dataset.warn=amount>=90?'high':amount>=75?'mid':'low';
}
function readLayout(){
  pendingLayout=0;
  if (!live || !editor?.isConnected || !prefs.stats || !badge.isConnected) return;
  const target=gauge?.getBoundingClientRect().width ? gauge : model;
  const at=target?.getBoundingClientRect();
  const base=editor.getBoundingClientRect();
  if(!base.width || !at?.width || getComputedStyle(editor).position==='static') {
    badge.dataset.flow='row';return;
  }
  const x=at.left-9, y=at.top+at.height/2, w=rail.getBoundingClientRect().width;
  let fit=x-w>=base.left+9 && y>base.top+10 && y<=base.bottom-10;
  if(fit) for(const ctrl of editor.querySelectorAll('button,[role=button],[data-composer-leading-controls]')){
    const r=ctrl.getBoundingClientRect();
    if(r.width && r.right>x-w-4 && r.left<at.left-2 && r.top<y+10 && r.bottom>y-10) {fit=false;break;}
  }
  const flow=fit?'gap':'row';
  if(badge.dataset.flow!==flow)badge.dataset.flow=flow;
  if(fit){
    badge.style.left=(x-base.left-editor.clientLeft)+'px';
    badge.style.top=(y-base.top-editor.clientTop+editor.scrollTop)+'px';
  }
}
function layout(){if(!pendingLayout && prefs.stats && live)pendingLayout=requestAnimationFrame(readLayout);}
const sizes=new ResizeObserver(layout);
const gaugeWatch=new MutationObserver(()=>{drawStats();layout();});
function clearSample(){
  owner=sample=null;
  drawStats();
}
function bindEditor(){
  const next=Array.from(root.querySelectorAll(boxSelector)).find(n=>!n.closest('[data-app-shell-active-page="false"],[role=dialog],[inert]') && n.getClientRects().length);
  if (editor!==next) {editor=next;clearSample();}
  sizes.disconnect();
  gaugeWatch.disconnect();
  gauge=editor?.querySelector(gaugeSelector);
  model=editor?.querySelector(picker);
  if (!editor || !prefs.stats || (!model&&!gauge) ||
      (!gauge && !editor.closest('[data-composer-placement="thread"],[data-thread-scroll-footer],[data-thread-find-composer]'))) {
    badge.remove();return;
  }
  if (editor!==badge.parentNode) {badge.dataset.flow='gap';editor.append(badge);}
  if(gauge)gaugeWatch.observe(gauge,{attributes:true,attributeFilter:['aria-label','data-context-usage']});
  for(const node of [editor,model,gauge,rail,editor.querySelector('[data-composer-leading-controls]')])
    if(node)sizes.observe(node);
  drawStats();layout();
}
function activeThread(id,turn,host) {
  const row=root.querySelector(selectedSelector);
  if(row){
    const {appActionSidebarThreadId:thread,appActionSidebarThreadHostId:server}=row.dataset;
    if (!server || !host || server===host) return thread===id || thread===host+':'+id;
    return false;
  }
  const page=editor.closest('[data-app-shell-active-page],main,[data-app-shell-main-pane]');
  return !!page?.querySelector('[data-content-search-turn-key="'+CSS.escape(turn)+'"]');
}
function usageEvent(event) {
  if(event.source!==window || event.origin!==location.origin)return;
  const data=event.data;
  if(data?.type!=='mcp-notification')return;
  if(data.method==='account/updated' || data.method==='account/rateLimits/updated'){
    if(data.hostId!=null && data.hostId!=='local')return;
    if(data.method==='account/updated')return setWeek(null);
    const limits=data.params?.rateLimitsByLimitId?.codex ?? data.params?.rateLimits;
    const week=weeklySnapshot(limits,Date.now());
    if(week)setWeek(week);
    return;
  }
  if(!prefs.stats || !editor?.isConnected || !badge.isConnected || document.hidden ||
     !['turn/started','thread/tokenUsage/updated'].includes(data.method))return;
  const msg=data.params;
  const id=msg?.threadId,turn=msg?.turnId??msg?.turn?.id;
  if(![id,turn].every(x=>typeof x==='string' && /^[a-zA-Z0-9_-]{1,120}$/.test(x)))return;
  if(!activeThread(id,turn,data.hostId))return;
  // A thread-selection notification can precede its first counter in the same frame.
  if(reset){clearSample();reset=false;}
  if(owner!==id) {sample=null;owner=id;}
  if(data.method==='turn/started') sample={turn,session:sample?.session,sessionHint:sample?.sessionHint};
  else sample=sampleCounters(sample,turn,msg.tokenUsage,performance.now());
  drawStats();
}
listen(window,'message',usageEvent);
listen(window,'resize',()=>{placeDock();layout();},{passive:true});
listen(navigator.windowControlsOverlay,'geometrychange',placeDock);
onRemove(()=>{
  clearTimeout(weekExpiry);
  sizes.disconnect();weekWatch.disconnect();gaugeWatch.disconnect();
  cancelAnimationFrame(pendingLayout);badge.remove();
});

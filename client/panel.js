function icon(){
  const ns='http://www.w3.org/2000/svg';
  const svg=document.createElementNS(ns,'svg');
  for (const [attr,v] of Object.entries({width:19,height:19,viewBox:'0 0 24 24','aria-hidden':true}))svg.setAttribute(attr,v);
  const gradient=document.createElementNS(ns,'linearGradient');
  gradient.id='auren-ink-'+icon.serial++;
  gradient.setAttribute('x2','1');gradient.setAttribute('y2','0.6');
  for(const [offset,color] of [['0','#158EDB'],['.52','#375DDE'],['1','#8A50DB']]){
    const stop=document.createElementNS(ns,'stop');
    stop.setAttribute('offset',offset);stop.setAttribute('stop-color',color);gradient.append(stop);
  }
  const shape=document.createElementNS(ns,'path');
  shape.setAttribute('fill','url(#'+gradient.id+')');
  shape.setAttribute('d','M1 21 10 3H14L23 21H18L12 8L6 21Z M9 18L11 14H16L18 18Z');
  svg.append(gradient,shape);
  return svg;
}
icon.serial=0;
const dock = element('div'); dock.id='tools';
const meterButton=button('',()=>showQuota());
meterButton.id='quota';meterButton.hidden=true;
const ring=element('span');ring.id='ring';meterButton.append(ring);
const launcher=button('',()=>togglePanel());
launcher.id='launch'; launcher.append(icon());
launcher.title='Auren 定制 · Alt + Shift + P';
launcher.setAttribute('aria-label','Auren 定制');
launcher.setAttribute('aria-keyshortcuts','Alt+Shift+P');
launcher.setAttribute('aria-expanded','false');
dock.append(meterButton,launcher);
const sheet=element('section'); sheet.id='sheet';sheet.hidden=true;
sheet.setAttribute('role','dialog');sheet.setAttribute('aria-label','Auren 定制');
const head=element('header');
const logo=icon();
const close=button('×',()=>togglePanel(false));close.id='close';close.setAttribute('aria-label','关闭');
head.append(logo,element('strong','','Auren'),element('small','grow','定制'),close);
const tabs=element('nav'), body=element('main'), foot=element('footer');
const feedback=element('span');feedback.id='feedback';feedback.setAttribute('role','status');
const undo=button('还原本页',resetTab);undo.id='undo';
const commit=button('保存',saveDraft);commit.id='commit';
foot.append(undo,feedback,commit);sheet.append(head,tabs,body,foot);
shadow.append(dock,sheet);
let active=0,draft=null,before=null,dirty=false;
const tabNames=['模型别名','侧栏','显示与统计'];
function report(text,warn=false) { put(feedback,text);feedback.classList.toggle('warn',warn); }
function changed() {dirty=true;report('尚未保存');}
function line(label,checked,run) {
  const box=element('input');box.type='checkbox';box.checked=checked;
  box.onchange=()=>{run(box.checked);saveSwitches();};
  const row=element('label','row');row.append(element('span','',label),box);
  return row;
}
function inputFor(label,value,limit,apply) {
  const field=element('input');field.type='text';field.maxLength=limit;field.value=value;
  field.autocomplete='off';field.spellcheck=false;field.setAttribute('aria-label',label);
  field.oninput=()=>{apply(field.value);changed();};
  return field;
}
function modelRows() {
  body.append(element('p','','勾选立即生效，别名编辑后点保存。别名只改本机显示，实际模型和服务商不变。'));
  const h=element('div','title');h.append(element('span','','展示 / 实际模型'),element('span','','显示名称')); body.append(h);
  for(const name of knownModels) {
    const value=draft.models[name] ??= {hidden:true,alias:''};
    const row=element('div','model');
    const checked=element('input');checked.type='checkbox';checked.checked=!value.hidden;
    const nameTag=element('label');nameTag.append(checked,document.createTextNode(name));
    const alias=inputFor(name+' 别名',value.alias,48,v=>value.alias=v);
    alias.placeholder='使用原名';
    checked.onchange=()=>{value.hidden=!checked.checked;saveSwitches();};
    row.append(nameTag,alias);body.append(row);
  }
  body.append(element('p','','遇到新型号时，先打开一次官方模型列表，再回这里勾选。未勾选的型号仍可作为当前模型运行。'));
}
function sideRows() {
  body.append(element('h3','','显示侧栏入口'),element('p','','勾选立即保存。「新聊天」始终保留。'));
  for (const [k,name] of Object.entries(navChoices)) {
    body.append(line(name,draft.nav.includes(k),v=>{draft.nav=draft.nav.filter(x=>x!==k);if(v)draft.nav.push(k);}));
  }
  body.append(element('h3','','个人信息'),line('隐藏个人信息按钮',draft.hideProfile,v=>draft.hideProfile=v));
}
function displayRows() {
  body.append(element('h3','','本地名称'));
  for(const [id,label,max] of [['brand','左上角标题',24],['hint','输入框提示',48]]) {
    const row=element('label','pair');
    row.append(element('span','',label),inputFor(label,draft[id],max,v=>draft[id]=v));body.append(row);
  }
  body.append(element('h3','','用量'),line('右上角彩色额度圈',draft.ring,v=>draft.ring=v),
    line('缓存 / TPS / 上下文',draft.stats,v=>draft.stats=v));
  const scope=element('select');scope.setAttribute('aria-label','缓存统计范围');
  scope.append(new Option('整个会话','all'),new Option('最近请求','last'));
  scope.value=draft.latest?'last':'all';
  scope.onchange=()=>{draft.latest=scope.value==='last';saveSwitches();};
  const row=element('label','row');row.append(element('span','','缓存统计范围'),scope);
  const exit=button('本窗口停用 Auren',dispose);exit.id='exit';
  body.append(row,element('p','','只显示客户端已提供的数据。未收到有效用量时显示 —，不额外请求。'),exit);
}
function paintPanel() {
  tabs.replaceChildren();
  tabNames.forEach((name,index)=>{
    const t=button(name,()=>{active=index;paintPanel();tabs.children[index].focus();});
    t.setAttribute('aria-pressed',String(index===active));tabs.append(t);
  });
  put(undo,active===0?'清空别名':'还原本页');
  body.replaceChildren();[modelRows,sideRows,displayRows][active]();body.scrollTop=0;
}
function resetTab(){
  const defaults=normalize();
  if(active===0)for(const k of knownModels)draft.models[k]={alias:'',hidden:draft.models[k]?.hidden??true};
  if(active===1){draft.nav=Object.keys(navChoices);draft.hideProfile=false;}
  if(active===2)for(const k of ['brand','hint','ring','stats','latest'])draft[k]=defaults[k];
  changed();paintPanel();report('保存后生效');
}
function saveSwitches(){
  // Never commit unfinished text while toggling a different control.
  const next=normalize(draft);
  next.brand=prefs.brand;next.hint=prefs.hint;
  for(const [name,value] of Object.entries(next.models))value.alias=prefs.models[name]?.alias || '';
  if(!persist(next)){
    for(const k of ['nav','hideProfile','stats','ring','latest']) draft[k]=structuredClone(prefs[k]);
    for(const [name,item] of Object.entries(draft.models))item.hidden=prefs.models[name]?.hidden!==false;
    paintPanel();
  }else report(dirty?'开关已存，文字待保存':'已保存');
}
function persist(next){
  const labels=new Set();
  for(const [name,m] of Object.entries(next.models)){
    if(m.hidden)continue;
    const v=(m.alias||name).toLowerCase();
    if(labels.has(v))return report('模型名称重复，请修改',true);
    labels.add(v);
  }
  try { localStorage.setItem(storageKey,JSON.stringify(next)); }
  catch {return report('无法写入本地设置',true);}
  prefs=next;refresh();return true;
}
function saveDraft(){
  if(!persist(normalize(draft)))return;
  dirty=false;draft=structuredClone(prefs);paintPanel();report('已保存');
}
function togglePanel(show=sheet.hidden){
  if(show===!sheet.hidden)return;
  sheet.hidden=!show;
  launcher.setAttribute('aria-expanded',String(show));
  if(show){
    before=document.activeElement;
    draft=structuredClone(prefs);dirty=false;report('');
    paintPanel();tabs.children[active].focus({preventScroll:true});
  } else {
    draft=null;body.replaceChildren();
    if(before?.isConnected)before.focus({preventScroll:true});
  }
}
listen(window,'keydown',e=>{
  if(e.isComposing)return;
  if(e.altKey&&e.shiftKey&&!e.ctrlKey&&!e.metaKey&&e.code==='KeyP'){
    e.preventDefault();e.stopPropagation();if(!e.repeat)togglePanel();
  } else if(!sheet.hidden && e.key==='Escape'){
    e.preventDefault();e.stopPropagation();togglePanel(false);
  }
},{capture:true});
listen(sheet,'keydown',e=>{
  e.stopPropagation();
  if(!e.isComposing && e.key==='Enter' && e.target.type==='text'){e.preventDefault();saveDraft();}
});
listen(document,'pointerdown',e=>{
  if(!sheet.hidden&&!dirty&&!e.composedPath().includes(anchor))togglePanel(false);
},{capture:true,passive:true});
listen(window,'storage',e=>{
  if(e.key!==storageKey)return;
  prefs=readPrefs();refresh();
  if(sheet.hidden)return;
  if(dirty)return report('其他窗口已修改，保存会覆盖',true);
  draft=structuredClone(prefs);paintPanel();
});

const checks=[];
function ok(value,name) { if(!value)throw Error(name);checks.push(name); }
const wait=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
const $=s=>document.querySelector(s);
// Chromium is started with a new disposable profile for every run.
ok(localStorage.length===0,'isolated test storage');
const legacy='codex-prism.model-aliases.v1';
const old=JSON.stringify({'GPT-6.3 Astra':{alias:'DeepSeek V4.1-Flash',hidden:false}});
localStorage.setItem(legacy,old);
localStorage.setItem('codex-prism.sidebar-visible.v1','["space"]');
const fake=document.createElement('div');fake.id='codex-prism-dock-host';document.body.append(fake);
ok(load()==='conflict','Prism coexistence blocked');fake.remove();
ok(load()==='loaded','independent bootstrap');await wait();
const firstImport=JSON.parse(localStorage.getItem('prismatic.desktop.v1'));
ok(firstImport.nav.join(',')==='space' && firstImport.models['GPT-6.3 Astra'].alias==='DeepSeek V4.1-Flash',
  'copy legacy settings even when the previous app never saved a profile');
const get=()=>$('#prismatic-desktop').shadowRoot;
const ui=s=>get().querySelector(s);
const bar=()=>$('#prismatic-metrics').shadowRoot;
const text=s=>getComputedStyle($(s),'::before').content;
const shown=n=>!!n?.getClientRects().length;
ok(text('#reasoning').includes('DeepSeek V4.1-Flash'),'import model alias');
ok(text('.placeholder').includes('和 Prismatic 一起工作'),'placeholder');
ok(text('aside button').includes('Prismatic'),'brand');
ok(shown($('button[data-sidebar-destination*=space]'))&&!shown($('button[data-sidebar-destination*=skills]')),'sidebar import');
ok(!shown($('[data-skydive-launcher]'))&&!shown($('[aria-label="打开个人资料菜单"]')),'private footer');
ok(ui('header strong').textContent==='Prismatic' && ui('#launch').title.startsWith('Prismatic '),'panel and launcher brand');
ok(ui('#sheet').getAttribute('aria-label')==='Prismatic 定制' &&
  ui('#launch').title==='Prismatic 定制 · Alt + Shift + P','dialog title and shortcut');
const iceIcons=[ui('#launch > img.prismatic-icon'),ui('header > img.prismatic-icon')];
await Promise.all(iceIcons.map(image=>image.decode()));
ok(iceIcons[0].src===iceIcons[1].src && iceIcons[0].src.startsWith('data:image/png;base64,') &&
  iceIcons.every(image=>image.naturalWidth===57 && image.naturalHeight===57),'same embedded ice artwork in both locations');
ok(iceIcons.every(image=>image.alt==='' && !image.draggable && getComputedStyle(image).pointerEvents==='none') &&
  ui('#launch').getAttribute('aria-label')==='Prismatic 定制','decorative icons keep accessible button and click target');
ok(ui('#quota').title==='17%','weekly ring');
const ringStyle=getComputedStyle(ui('#ring'));
ok(ringStyle.width==='18px' && ringStyle.height==='18px' && ringStyle.maskImage!=='none' &&
  ringStyle.borderRadius==='0px','weekly ring uses one mask for both edges at native size');
const arc=ringStyle.backgroundImage;
ok(arc.startsWith('conic-gradient(') && (!arc.includes('from ') || arc.startsWith('conic-gradient(from 0deg,')) &&
  ringStyle.transform==='none' && ringStyle.rotate==='none','weekly ring starts at twelve o’clock');
for(const remaining of [100,99.5,75,50,25,0]){
  $('[aria-label="用量"]').setAttribute('aria-description','每周用量：剩余 '+remaining+'%');await wait();
  // The two coincident color stops mark the boundary between used and remaining quota.
  const stops=Array.from(ringStyle.backgroundImage.matchAll(/([\d.]+)%/g),m=>Number(m[1]));
  ok(stops.at(-2)===100-remaining && stops.at(-1)===100-remaining &&
    !ui('#quota').hidden && ui('#quota').title===remaining+'%','weekly ring shows usage with '+remaining+'% remaining');
}
const notify=(method,params,hostId='local',origin=location.origin)=>window.dispatchEvent(
  new MessageEvent('message',{origin,source:window,data:{type:'mcp-notification',method,params,hostId}}));
const limits=(snapshot,...args)=>notify('account/rateLimits/updated',{rateLimits:snapshot},...args);
const week=(usedPercent,resetsAt=Math.floor(Date.now()/1000)+3600)=>({windowDurationMins:10080,usedPercent,resetsAt});
const nativeQuota=$('button[aria-label="用量"]');
const footer=nativeQuota.parentElement;
const ringShows=number=>!ui('#quota').hidden && !ui('#ring').hasAttribute('data-pending') &&
  ui('#quota').title===number+'%' && ui('#ring').style.getPropertyValue('--left')===number+'%';
const pending=()=>!ui('#quota').hidden && ui('#ring').hasAttribute('data-pending') &&
  ui('#quota').title==='—' && !ui('#ring').style.getPropertyValue('--left');
limits({limitId:'codex',primary:week(52)});
nativeQuota.remove();await wait();
ok(ringShows(48),'weekly quota survives removal of the native button from a visible sidebar');
ok(ui('#quota').getAttribute('aria-disabled')==='true' && ui('#ring').offsetWidth===18,'no menu action advertised without native target');
const shortWindow={...week(6),windowDurationMins:300};
limits({primary:shortWindow,secondary:week(57)});
ok(ringShows(43),'accept the seven-day window in secondary and ignore five-hour usage');
limits({limitId:'review',primary:week(10)});
limits({primary:week(12)},'other');
limits({primary:week(20)},'local','https://example.invalid');
limits({primary:week(1,1)});
limits({primary:shortWindow});
for(const used of [null,'60',false,100.01,-1,NaN,Infinity])limits({primary:week(used)});
ok(ringShows(43),'reject other buckets, nonlocal or foreign messages, stale and invalid percentages');
notify('account/rateLimits/updated',{rateLimitsByLimitId:{codex:{primary:week(100)}},rateLimits:{primary:week(0)}});
ok(ringShows(0),'prefer explicit codex bucket and support zero remaining');
limits({primary:week(0,null)});
ok(ringShows(100),'support full remaining quota without a reset timestamp');
notify('account/updated',{});
ok(pending(),'account change clears quota without implying full remaining quota');
limits({primary:shortWindow});
ok(pending(),'five-hour usage alone is never weekly');
const resetSecond=Math.ceil(Date.now()/1000)+1;
limits({primary:week(12,resetSecond)});
ok(ringShows(88),'current quota accepted until reset time');
await new Promise(resolve=>setTimeout(resolve,resetSecond*1000-Date.now()+100));
ok(pending() && ringStyle.backgroundImage.includes('repeating-conic-gradient'),
  'expired quota becomes a dashed ring without another message');
nativeQuota.removeAttribute('aria-description');
footer.append(nativeQuota);await wait();
nativeQuota.setAttribute('aria-description','5 小时剩余 94%，每周用量：剩余 41%');await wait();
ok(ringShows(41),'native usage description arriving late selects the weekly percentage');
let opened=0;nativeQuota.addEventListener('pointerdown',()=>opened++,{once:true});
ui('#quota').click();
ok(opened===1 && !ui('#quota').hasAttribute('aria-disabled'),'restore click action once native menu returns');
nativeQuota.setAttribute('aria-description','Weekly usage: 57% used');await wait();
ok(ringShows(43),'native label can report used rather than remaining');
limits({primary:week(17)});
ok(ringShows(43),'native weekly percentage takes priority over a buffered notification');
notify('account/updated',{});
nativeQuota.setAttribute('aria-description','5 小时剩余 80%');await wait();
ok(pending() && !nativeQuota.hasAttribute('data-hn-week'),'leave unrelated native usage controls visible');
nativeQuota.setAttribute('aria-description','每周用量：剩余 0%');await wait();
const send=(id,out,origin=location.origin)=>window.dispatchEvent(new MessageEvent('message',{origin,source:window,data:{type:'mcp-notification',method:'thread/tokenUsage/updated',
  params:{threadId:id,turnId:'abc',tokenUsage:{total:{inputTokens:1000,cachedInputTokens:966,outputTokens:out},
    last:{inputTokens:200,cachedInputTokens:120,outputTokens:out}}}}}));
send('demo',8,'https://example.invalid');await wait();
ok(bar().querySelector('b').textContent==='—','foreign origin ignored');
send('other',20);await wait();
ok(bar().querySelector('b').textContent==='—','other thread ignored');
send('demo',100);await new Promise(r=>setTimeout(r,320));send('demo',116);await wait();
ok(bar().textContent.includes('96.6%'),'cache ratio');
ok(Number(bar().querySelectorAll('b')[1].textContent)>0,'TPS from two samples');
ok(bar().textContent.includes('18%'),'native context read');
$('[data-context-usage]').setAttribute('aria-label','上下文用量 94%');await wait();
ok(bar().querySelector('.context').dataset.warn==='high','context warning');
const box=$('[data-composer-surface-variant]');
box.style.width='340px';await wait();await wait();
ok($('#prismatic-metrics').dataset.flow==='row','narrow composer safe layout');
box.style.width='';await wait();await wait();
ok($('#prismatic-metrics').dataset.flow==='gap','wide composer inline');
const menu=document.createElement('div');menu.className='contents';
menu.innerHTML='<div role="menu" data-state="open" aria-labelledby="reasoning"><div role="menuitemradio"><span>GPT-6.3 Astra</span></div><div role="menuitemradio"><span>GPT-6.2 Sol</span></div></div>';
document.body.append(menu);await wait();
ok(text('[role=menuitemradio] span').includes('DeepSeek'),'picker uses alias');
ok(!shown($('[role=menuitemradio]:last-child')),'hidden model omitted');
ok(load()==='existing' && document.querySelectorAll('#prismatic-desktop').length===1,'idempotent load');
ui('#launch').click();
ok(iceIcons.every(image=>image.offsetWidth===19 && image.offsetHeight===19),'both ice icons render at 19px');
ok(ui('.model input[type=text]').value==='DeepSeek V4.1-Flash','settings keep original mapping');
const alias=ui('.model input[type=text]');alias.value='QA "1"';alias.dispatchEvent(new Event('input'));
ui('#commit').click();await wait();
ok(text('#reasoning').includes('QA'),'alias edit');
ui('nav button:nth-child(2)').click();
ui('input[type=checkbox]').click();await wait();
ok(shown($('[data-sidebar-destination^="builtin:orbit"]')),'toggle dot');
ok(localStorage.getItem(legacy)===old,'legacy config untouched');
ui('#close').click();
const side=$('aside');side.remove();await wait();
ok(pending(),'removed sidebar never leaves a stale percentage');
$('#root').prepend(side.cloneNode(true));await wait();
ok(!ui('#quota').hidden && shown($('[data-sidebar-destination^="builtin:orbit"]')),'restored sidebar');
const next=box.cloneNode(true);
next.querySelector('#prismatic-metrics')?.remove();next.querySelector('[data-context-usage]').remove();
box.replaceWith(next);await wait();
ok(text('#reasoning').includes('QA')&&!$('#prismatic-metrics'),'new chat with alias and no stale stats');
next.replaceWith(box);await wait();
ok(bar().querySelector('b').textContent==='—','switch clears stale sample');
const shortcut=()=>window.dispatchEvent(new KeyboardEvent('keydown',{bubbles:true,code:'KeyP',altKey:true,shiftKey:true}));
shortcut();await wait();
ok(!ui('#sheet').hidden,'keyboard open');
ui('nav button:nth-child(2)').click();
const controls=get().querySelectorAll('main input');
ok(controls.length===6,'sidebar toggles including privacy');
controls[4].click();controls[5].click();
ok(shown($('[data-skydive-launcher]'))&&shown($('[aria-label="打开个人资料菜单"]')),'footer visibility');
controls[4].click();controls[5].click();
ui('nav button:nth-child(3)').click();
ok(ui('#exit').textContent==='本窗口停用 Prismatic','display page brand');
const form=get().querySelectorAll('main input');
form[0].value='Local title';form[0].dispatchEvent(new Event('input'));
form[2].click();
ok(ui('#quota').hidden && getComputedStyle($('button[aria-label="用量"]')).visibility==='visible','disable top ring');
ok(text('aside button').includes('Prismatic'),'checkbox preserves pending title without applying it');
form[2].click();form[3].click();
ok(!$('#prismatic-metrics'),'stats optional');
const weekNode=$('button[aria-label="用量"]');
const description=weekNode.getAttribute('aria-description');
weekNode.removeAttribute('aria-description');await wait();
limits({limitId:'codex',primary:week(61)});
ok(ringShows(39),'weekly notices independent of composer stats setting');
form[2].click();
limits({primary:week(62)});
ok(ui('#quota').hidden,'weekly event respects ring toggle');
form[2].click();
ok(ringShows(38),'reenabling uses the most recent valid weekly report');
notify('account/updated',{});
weekNode.setAttribute('aria-description',description);await wait();
form[3].click();ui('#commit').click();
ok(text('aside button').includes('Local title'),'branding saved');
shortcut();await wait();
ok(ui('#sheet').hidden,'keyboard close');
menu.innerHTML='<div role="menu" data-state="open" aria-labelledby="permissions"><div><div><span>应如何批准 ChatGPT 操作？</span><button>了解更多</button></div></div><div role="menuitem">请求批准</div></div>';
await wait();
ok(text('[role=menu] span').includes('应如何批准操作？') && $('[role=menuitem]').textContent==='请求批准','permission label only');
const log=$('[data-live-response-surface]');
let updates=0;
let scans=0;
const app=$('#root');const originalQuery=app.querySelectorAll;
app.querySelectorAll=function(...args){ scans++;return originalQuery.apply(this,args); };
const monitor=new MutationObserver(()=>updates++);
monitor.observe($('#prismatic-metrics'),{attributes:true});monitor.observe($('#prismatic-desktop'),{childList:true});
for(let i=0;i<200;i++){log.append(document.createElement('span'));log.dispatchEvent(new Event('scroll'));await Promise.resolve();}
await wait();monitor.disconnect();
delete app.querySelectorAll;
ok(!updates && scans===0,'200 streaming updates and scroll events without tool rebuilds or root querySelectorAll');
const host=$('#prismatic-desktop');
for(let i=0;i<20;i++){
  const old=$('[data-composer-surface-variant]');
  const fresh=old.cloneNode(true);
  fresh.querySelector('#prismatic-metrics')?.remove();
  old.replaceWith(fresh);
  await wait();
}
ok(host===$('#prismatic-desktop')&&document.querySelectorAll('#prismatic-metrics').length===1,'20 composer switches, single instance');
const modelButton=$('#reasoning');
modelButton.querySelector('[data-model-selection-label]').dataset.modelSelectionLabel='gpt-6.2-sol';
ok(getComputedStyle(modelButton.querySelector('span')).display!=='none','no alias falls back to native model');
modelButton.querySelector('[data-model-selection-label]').dataset.modelSelectionLabel='gpt-6.3-astra';
document.documentElement.dataset.theme='dark'; await wait();
ok(host.hasAttribute('data-dark'),'dark theme');
document.documentElement.dataset.theme='light';
menu.remove();
window[Symbol.for('prismatic.desktop')].dispose();await wait();
ok(!$('#prismatic-desktop')&&!$('#prismatic-metrics')&&!$('[data-hn-off]')&&shown($('[data-skydive-launcher]')),'complete teardown');
ok(load()==='loaded' && text('#reasoning').includes('QA'),'reload saved alias');
window[Symbol.for('prismatic.desktop')].dispose();
localStorage.removeItem('prismatic.desktop.v1');
$('[aria-label="用量"]').setAttribute('aria-description','每周用量：剩余 68%');
$('[data-context-usage]').setAttribute('aria-label','上下文用量 38%');
localStorage.setItem(legacy,'not-json');
ok(load()==='loaded','invalid storage handled');
document.body.append(fake);await wait();
ok(!$('#prismatic-desktop'),'release window if old tool starts');
fake.remove();localStorage.setItem(legacy,old);
localStorage.removeItem('prismatic.desktop.v1');
const historical='herness.desktop.v1';
const prev={brand:'Prism '+historical.split('.')[0],hint:'和 Prism 一起工作',nav:['dot'],models:JSON.parse(old),hideProfile:false,latest:true};
localStorage.setItem(historical,JSON.stringify(prev));
ok(load()==='loaded','legacy upgrade');
const migrated=JSON.parse(localStorage.getItem('prismatic.desktop.v1'));
ok(migrated.brand==='Prismatic' && migrated.hint==='和 Prismatic 一起工作','new default names');
ok(migrated.models['GPT-6.3 Astra'].alias==='DeepSeek V4.1-Flash' && migrated.nav[0]==='dot' && !migrated.hideProfile && migrated.latest,'legacy settings preserved');
ok(localStorage.getItem(historical)===JSON.stringify(prev),'previous version untouched');
window[Symbol.for('prismatic.desktop')].dispose();
localStorage.removeItem('prismatic.desktop.v1');
const formerName=historical.split('.')[0].toUpperCase();
localStorage.setItem(historical,JSON.stringify({...prev,brand:'Codex · '+formerName,
  hint:'今天和 Prism '+formerName+' 一起写代码'}));
ok(load()==='loaded' && text('aside button').includes('Prismatic') &&
  text('.placeholder').includes('今天和 Prismatic 一起写代码'),'replace previous name inside custom hint');
window[Symbol.for('prismatic.desktop')].dispose();
localStorage.removeItem('prismatic.desktop.v1');
localStorage.setItem(historical,JSON.stringify({...prev,brand:'个人工作台',hint:'继续编写'}));
ok(load()==='loaded' && text('aside button').includes('个人工作台') &&
  text('.placeholder').includes('继续编写'),'retain unrelated custom labels');
window[Symbol.for('prismatic.desktop')].dispose();
localStorage.removeItem('prismatic.desktop.v1');
localStorage.removeItem(historical);
// Verify migration without reading or writing the real desktop profile.
const formerStorage='auren.desktop.v1', currentStorage='prismatic.desktop.v1';
const currentApp=Symbol.for('prismatic.desktop'), formerApp=Symbol.for('auren.desktop');
const earlier={brand:'Auren',hint:'和 Auren 一起工作',nav:['skills','skydive'],
  models:{'GPT-6.3 Astra':{hidden:false,alias:'Auren / QA'},'GPT-6.2 Astra':{hidden:true,alias:'Other'}},
  hideProfile:false,stats:false,ring:false,latest:true};
localStorage.setItem(historical,JSON.stringify(prev));
localStorage.setItem(formerStorage,JSON.stringify(earlier));
const formerHost=document.createElement('div');formerHost.id='auren-desktop';
const formerPanel=document.createElement('section');formerPanel.id='sheet';
formerHost.attachShadow({mode:'open'}).append(formerPanel);document.body.append(formerHost);
let releases=0;
window[formerApp]={dispose(){releases++;formerHost.remove();delete window[formerApp];}};
ok(load()==='previous-open' && !releases && formerHost.isConnected && !window[currentApp] &&
  !localStorage.getItem(currentStorage),'open prior settings preserved before import');
formerPanel.hidden=true;
ok(load()==='loaded' && releases===1 && !formerHost.isConnected && !$('#auren-desktop'),'closed prior UI replaced once');
ok(window[currentApp]===window[formerApp] && load()==='existing' && releases===1,'old launch guard reuses one instance');
const imported=JSON.parse(localStorage.getItem(currentStorage));
ok(imported.brand==='Prismatic' && imported.hint==='和 Prismatic 一起工作' &&
  text('aside button').includes('Prismatic') && text('.placeholder').includes('和 Prismatic 一起工作'),'previous defaults upgraded');
ok(Object.keys(imported.models).length===2 &&
  imported.models['GPT-6.3 Astra'].alias==='Auren / QA' && !imported.models['GPT-6.3 Astra'].hidden &&
  imported.models['GPT-6.2 Astra'].hidden && imported.models['GPT-6.2 Astra'].alias==='Other' &&
  text('#reasoning').includes('Auren / QA'),'previous aliases and hidden choices preserved');
ok(imported.nav.join(',')==='skills,skydive' && !imported.hideProfile && !imported.ring && !imported.stats &&
  imported.latest && ui('#quota').hidden && !$('#prismatic-metrics'),'previous menu privacy and usage options preserved');
ok(localStorage.getItem(formerStorage)===JSON.stringify(earlier),'previous settings unchanged');
window[currentApp].dispose();
ok(!window[currentApp] && !window[formerApp],'both launcher keys released');
const custom={...earlier,brand:'Auren Lab',hint:'和 Auren 团队一起写代码'};
localStorage.setItem(formerStorage,JSON.stringify(custom));
ok(load()==='loaded' && text('aside button').includes('Prismatic'),'new configuration wins over previous versions');
window[currentApp].dispose();localStorage.removeItem(currentStorage);
ok(load()==='loaded' && text('aside button').includes(custom.brand) &&
  text('.placeholder').includes(custom.hint),'user-defined names and hints stay unchanged');
ui('#launch').click();ui('nav button:nth-child(3)').click();
ui('#undo').click();ui('#commit').click();
ok(text('aside button').includes('Prismatic') && text('.placeholder').includes('和 Prismatic 一起工作'),'reset restores new brand');
window[currentApp].dispose();
localStorage.setItem(currentStorage,'[]');localStorage.setItem(formerStorage,'not-json');
ok(load()==='loaded' && JSON.parse(localStorage.getItem(currentStorage)).nav[0]==='dot','malformed records fall back to valid legacy settings');
window[currentApp].dispose();
for(const id of [currentStorage,formerStorage,historical])localStorage.removeItem(id);
localStorage.removeItem(legacy);
localStorage.setItem('codex-prism.hide-sidebar-profile','0');
ok(load()==='loaded','upgrade with just sidebar and privacy settings');
const partial=JSON.parse(localStorage.getItem(currentStorage));
ok(!partial.hideProfile && partial.nav.join(',')==='space' && partial.models['GPT-6.3 Astra'].alias==='DeepSeek V4.1-Flash',
  'keep native defaults alongside previous sidebar and privacy settings');
window[currentApp].dispose();
localStorage.removeItem('codex-prism.hide-sidebar-profile');
localStorage.removeItem('codex-prism.sidebar-visible.v1');
ok(load()==='loaded' && shown($('[aria-label="打开个人资料菜单"]')) && shown($('[data-sidebar-destination*=space]')),
  'independent settings survive removal of earlier keys');
window[currentApp].dispose();
localStorage.removeItem(currentStorage);
ok(load()==='loaded' && !localStorage.getItem(currentStorage) && text('aside button').includes('Prismatic'),
  'fresh install has current defaults without unnecessary writes');
window[currentApp].dispose();
window.testSample=()=>send('demo',150);
window.testBase=()=>send('demo',140);
return 'PASS '+checks.length+' interface checks\n'+checks.join('\n');

// No wheel, scroll, pointermove, per-keystroke scan or transcript text watcher.
let workFrame=0, syncSide=false, syncEditor=false, reset=false;
function queue(sideChanged, editorChanged, newTurn=false) {
  syncSide ||= sideChanged;
  syncEditor ||= editorChanged;
  reset ||= newTurn;
  if(live && !workFrame && (syncSide||syncEditor||reset))workFrame=requestAnimationFrame(flush);
}
function flush(){
  workFrame=0;
  if(!live)return;
  if (reset)clearSample();
  if (syncSide){updateNavigation();bindWeek();}
  if (syncEditor)bindEditor();
  syncSide=syncEditor=reset=false;
}
function refresh() {
  for(const name of Object.keys(prefs.models))knownModels.add(name);
  labelRules();updateNavigation();bindWeek();bindEditor();placeDock();darkMode();findMenu();
}
const routeNodes='[data-app-shell-main-pane],[data-app-shell-active-page],'+boxSelector+','+picker+','+gaugeSelector;
const sideNodes=primary+','+side+','+weekSelector;
const branches=sideNodes+','+routeNodes;
const changes=new MutationObserver(list=>{
  if(document.hidden)return;
  for (const e of list){
    if(e.type==='attributes'){
      if(e.attributeName==='data-app-shell-active-page')queue(false,true,true);
      else if(e.attributeName==='data-app-action-sidebar-thread-selected')queue(false,true,true);
      else if(e.attributeName==='data-sidebar-destination')queue(true,false);
      else if(e.attributeName==='data-model-selection-label')layout();
      continue;
    }
    const parent=e.target;
    // Avoid subtree walks in chat content, the input and virtualized sidebar rows.
    if(parent.closest('[data-turn-transcript],[data-live-response-surface],.ProseMirror,[data-app-action-sidebar-thread-id]'))continue;
    if(badge.parentNode===null && prefs.stats && editor && Array.from(e.removedNodes).includes(badge))queue(false,true);
    if(parent.closest(primary)) {queue(true,false);continue;}
    if(editor?.isConnected===false || model?.isConnected===false || gauge?.isConnected===false)queue(false,true);
    if(weekly?.isConnected===false)queue(true,false);
    for(const n of e.addedNodes){
      if(n.nodeType!==1||n===badge)continue;
      if(n.matches('[data-turn-transcript],[data-live-response-surface],[data-app-action-sidebar-thread-id]'))continue;
      if(n.matches(branches) || (n.childElementCount && n.querySelector(branches))) {
        queue(true,true);break;
      }
    }
  }
});
const themeWatch=new MutationObserver(darkMode);
listen(document,'visibilitychange',()=>{if(!document.hidden){
  const current=root.querySelector(selectedSelector)?.dataset.appActionSidebarThreadId;
  queue(true,true,!!owner && (!current || (current!==owner&&!current.endsWith(':'+owner))));
  placeDock();
}});
listen(window,'popstate',()=>queue(true,true,true));
listen(window,'hashchange',()=>queue(false,true,true));
onRemove(()=>{changes.disconnect();themeWatch.disconnect();cancelAnimationFrame(workFrame);});
try{
  window[previousInstance]?.dispose();
  document.adoptedStyleSheets=[...document.adoptedStyleSheets,css];
  document.body.append(anchor);
  refresh();
  changes.observe(root,{subtree:true,childList:true,attributes:true,attributeFilter:[
    'data-app-shell-active-page','data-app-action-sidebar-thread-selected','data-sidebar-destination','data-model-selection-label'
  ]});
  themeWatch.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
  bindPortals();
  topWatch.observe(document.body,{childList:true});
  window[key]=Object.freeze({dispose,show:()=>togglePanel(true)});
  // A previously pinned launcher checks this key. It must not create a second toolbar.
  window[previousInstance]=window[key];
  return 'loaded';
} catch(error){
  dispose();
  throw error;
}

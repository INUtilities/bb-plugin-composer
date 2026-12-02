import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { needsFullWidthComposer } from './fluid-composer-layout.ts';

function fixture(){
 const dom=new JSDOM('<div id="row" style="padding:8px;column-gap:4px"><div id="left"></div><div id="scroll" data-promptbox-editor-scroll style="padding:0 4px"><div id="editor" style="line-height:24px"><p>draft</p></div></div><div id="right"></div></div>');
 const d=dom.window.document,row=d.getElementById('row')!,editor=d.getElementById('editor')!,left=d.getElementById('left')!,right=d.getElementById('right')!;
 let rowWidth=358,editorHeight=24,textWidth=200,rightWidth=36;
 row.getBoundingClientRect=()=>({width:rowWidth}as DOMRect);editor.getBoundingClientRect=()=>({height:editorHeight}as DOMRect);left.getBoundingClientRect=()=>({width:36}as DOMRect);right.getBoundingClientRect=()=>({width:rightWidth}as DOMRect);
 const create=d.createRange.bind(d);d.createRange=()=>{const r=create();r.getBoundingClientRect=()=>({width:textWidth}as DOMRect);return r;};
 return{dom,editor,probe:()=>needsFullWidthComposer(row,editor,left,right),text:(n:number)=>textWidth=n,height:(n:number)=>editorHeight=n,width:(n:number)=>rowWidth=n,actions:(n:number)=>rightWidth=n};
}
test('newlines and wrapping expand; a wide single line stays expanded until it also fits beside the controls',()=>{
 const f=fixture();try{
  assert.equal(f.probe(),false);f.height(48);assert.equal(f.probe(),true);
  f.height(24);f.text(290);assert.equal(f.probe(),true,'full-width one-line layout must not oscillate back to the narrow column');
  f.text(200);assert.equal(f.probe(),false);f.text(0);assert.equal(f.probe(),false);
 }finally{f.dom.window.close();}
});
test('viewport width and the actual send-action width participate in compact fit',()=>{
 const f=fixture();try{
  f.text(240);assert.equal(f.probe(),false);f.actions(68);assert.equal(f.probe(),true);
  f.width(500);assert.equal(f.probe(),false);f.width(250);assert.equal(f.probe(),true);
 }finally{f.dom.window.close();}
});

test('keeps the expanded layout when the text exceeds the compact column by a fraction of a pixel',()=>{
 const f=fixture();
 try{
  f.editor.querySelector('p')!.textContent='물ㄹ';
  // 358px에서 row·editor 여백, 두 컨트롤, 두 간격을 빼면 254px이다.
  f.text(254.3125);
  f.height(48);
  assert.equal(f.probe(),true,'the compact column wraps');
  f.height(24);
  assert.equal(f.probe(),true,'the full-width column must not collapse back into that wrap');
  f.text(254);
  assert.equal(f.probe(),false,'text that fits exactly can collapse');
 }finally{f.dom.window.close();}
});

// 이름을 다시 접을 때는 아이콘 폭으로 복귀하고 직접 입력한 줄바꿈은 유지한다.
test('uses the collapsed effort width after a preview without losing explicit newlines',()=>{
 const f=fixture();try{
  const options=f.dom.window.document.getElementById('left')!;
  options.innerHTML='<button data-bb-chat-ui-fluid-effort style="column-gap:6px"><span data-bb-chat-ui-fluid-effort-label>High</span></button>';
  options.getBoundingClientRect=()=>({width:96} as DOMRect);
  options.querySelector('span')!.getBoundingClientRect=()=>({width:50} as DOMRect);
  const button=options.querySelector('button')!;
  f.text(240);f.height(48);assert.equal(f.probe(),false);
  button.setAttribute('data-bb-chat-ui-fluid-effort-peek','');assert.equal(f.probe(),true);
  button.removeAttribute('data-bb-chat-ui-fluid-effort-peek');assert.equal(f.probe(),false);
  options.hidden=true;assert.equal(f.probe(),true,'hidden original controls must not affect the 06 slot layout');options.hidden=false;
  f.editor.innerHTML='<p>first</p><p>second</p>';assert.equal(f.probe(),true);
 }finally{f.dom.window.close();}
});

test('uses the compact model and effort widths when a phone draft can return to one line', () => {
 const f = fixture();
 try {
  const options = f.dom.window.document.getElementById('left')!;
  options.parentElement!.dataset.multiline = 'true';
  options.parentElement!.style.setProperty('--bb-chat-ui-fluid-compact-model-width', '32px');
  options.innerHTML = `<div data-bb-chat-ui-fluid-native-controls>
    <button aria-label="Provider, model and reasoning">Extended model name</button>
   </div><button data-bb-chat-ui-fluid-effort style="column-gap:6px"><span data-bb-chat-ui-fluid-effort-label>High</span></button>`;
  options.getBoundingClientRect = () => ({ width: 176 } as DOMRect);
  options.querySelector('button')!.getBoundingClientRect = () => ({ width: 112 } as DOMRect);
  options.querySelector('span')!.getBoundingClientRect = () => ({ width: 22 } as DOMRect);
  // The expanded options take 176px. Their compact footprint is 68px.
  f.text(222);
  assert.equal(f.probe(), false, 'the names must not keep a draft expanded');
  f.text(222.3125);
  assert.equal(f.probe(), true, 'fractional overflow must still wrap');
  f.editor.innerHTML = '<p>first<br>second</p>';
  f.height(48);
  f.text(60);
  let controlWidthReads = 0;
  options.querySelectorAll('button:first-child, [data-bb-chat-ui-fluid-effort-label]').forEach(control => {
   const measure = control.getBoundingClientRect.bind(control);
   control.getBoundingClientRect = () => { controlWidthReads++; return measure(); };
  });
  assert.equal(f.probe(), true, 'an explicit line break must stay expanded');
  assert.equal(controlWidthReads, 0);
  f.editor.innerHTML = '<p>first<br data-promptbox-quote-source="spacing">second</p>';
  assert.equal(f.probe(), false, 'a hidden quote separator leaves automatic wrapping to the compact fit check');
  assert.equal(controlWidthReads, 2);
 } finally { f.dom.window.close(); }
});

test('measures a clipped mention by its visible outer box instead of its long hidden label',()=>{
 const f=fixture();try{
  f.editor.innerHTML='<p><span style="margin:0 4px">very long clipped mention label</span></p>';
  f.editor.querySelector('span')!.getBoundingClientRect=()=>({width:140}as DOMRect);f.text(2000);
  assert.equal(f.probe(),false);
 }finally{f.dom.window.close();}
});

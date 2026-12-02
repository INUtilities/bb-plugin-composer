// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { FluidComposerBody } from './FluidComposerBody';
import { useEffect, useState } from 'react';
import { EASE } from '../lib/motion';
import { fluidComposerCss, injectFluidComposer } from '../lib/fluid-composer';
import { FLUID_EDITOR_FOLLOW_ANIMATION, FLUID_COMPOSER_INPUT_EASING } from '../lib/fluid-composer-height';

let reduced=false;
const listeners=new Set<()=>void>();
beforeEach(()=>{
 vi.useFakeTimers();reduced=false;listeners.clear();
 vi.stubGlobal('matchMedia',()=>({get matches(){return reduced;},addEventListener:(_type:string,fn:()=>void)=>listeners.add(fn),removeEventListener:(_type:string,fn:()=>void)=>listeners.delete(fn)}));
});
afterEach(()=>{cleanup();vi.useRealTimers();vi.unstubAllGlobals();});

// 호스트 초안이 편집기 DOM에 늦게 반영돼도 행 resize 없이 접힘을 다시 판정한다.
it('rechecks a host draft after the editor commits without a row resize',()=>{
 const bounds=vi.spyOn(HTMLElement.prototype,'getBoundingClientRect').mockImplementation(function(this:HTMLElement){return {left:0,top:0,width:400,height:this.classList.contains('ProseMirror')?(this.textContent?.includes('\n')?48:24):136} as DOMRect;});
 vi.stubGlobal('ResizeObserver',class{observe(){}disconnect(){}});
 // 호스트 초안을 편집기의 passive commit에서 적용하는 실제 수명을 재현한다.
 function CommittedEditor({text}:{text:string}){const [shown,setShown]=useState(text);useEffect(()=>setShown(text),[text]);return <div className="ProseMirror" style={{lineHeight:'24px'}}>{shown}</div>;}
 // 같은 입력 노드에 호스트의 새 초안만 전달한다.
 const draw=(text:string)=><FluidComposerBody draftText={text} editor={<CommittedEditor text={text}/>} options={<button>+</button>} actions={<button>전송</button>} attachments={null}/>;
 const view=render(draw('첫 줄\n다음 줄'));
 try{act(()=>vi.advanceTimersByTime(20));expect(view.container.querySelector('[data-bb-chat-ui-fluid-row]')?.getAttribute('data-multiline')).toBe('true');const editor=view.container.querySelector('.ProseMirror');view.rerender(draw('짧게'));act(()=>vi.advanceTimersByTime(20));expect(view.container.querySelector('[data-bb-chat-ui-fluid-row]')?.getAttribute('data-multiline')).toBe('false');expect(view.container.querySelector('.ProseMirror')).toBe(editor);}finally{view.unmount();bounds.mockRestore();}
});
// 펼친 본문에 인용만 붙이면 이전 DOM의 폭을 건너뛰고 폰과 폭 변경의 판정을 유지한다.
it.each([false, true])('keeps expanded body and rechecks new width after an appended quote on phone=%s', phone => {
 let rowWidth = 420;
 let widthReads = 0;
 let onRowResize = () => {};
 vi.stubGlobal('ResizeObserver', class {
  readonly notify: () => void;
  constructor(notify: () => void) { this.notify = notify; }
  observe(element: HTMLElement) {
   if (element.hasAttribute('data-bb-chat-ui-fluid-row')) onRowResize = this.notify;
  }
  disconnect() {}
 });
 const bounds = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function(this: HTMLElement) {
  if (this.hasAttribute('data-bb-chat-ui-fluid-row')) widthReads++;
  return { left: 0, top: 0, width: rowWidth, height: 48 } as DOMRect;
 });
 const body = '첫 본문\n다음 본문';
 // 인용을 추가해도 이미 두 줄인 일반 문단은 그대로 표시한다.
 const draw = (quote = false) => <FluidComposerBody phone={phone}
  draftText={quote ? `${body}\n\nA quote` : body} trailingQuoteStart={quote ? body.length + 2 : undefined}
  editor={<div className="ProseMirror" style={{ lineHeight: '24px' }}><p><br data-promptbox-quote-source="spacing"/>첫 본문<br/>다음 본문</p></div>}
  options={<button>옵션</button>} actions={<button>전송</button>}
  attachments={quote ? <button>A quote</button> : null} />;
 const view = render(draw());
 const row = view.container.querySelector('[data-bb-chat-ui-fluid-row]');
 try {
  act(() => vi.advanceTimersByTime(20));
  const measured = widthReads;
  view.rerender(draw(true));
  expect(widthReads).toBe(measured);
  expect(row?.getAttribute('data-multiline')).toBe('true');
  expect(view.getByRole('button', { name: 'A quote' })).toBeTruthy();
  act(() => vi.advanceTimersByTime(20));
  expect(widthReads).toBe(measured + 1);
  rowWidth = 260;
  act(() => { onRowResize(); vi.advanceTimersByTime(20); });
  expect(widthReads).toBe(measured + 2);
  expect(row?.getAttribute('data-multiline')).toBe('true');
 } finally {
  view.unmount();
  bounds.mockRestore();
 }
});


// 복원할 문단이 이미 여러 줄이면 편집기 연결 전후의 배치를 유지하고 빈 초안은 접는다.
it('keeps a restored quote and paragraph multiline on mount and collapses after a host clear',()=>{
 vi.stubGlobal('ResizeObserver',class{observe(){}disconnect(){}});
 const bounds=vi.spyOn(HTMLElement.prototype,'getBoundingClientRect').mockImplementation(function(this:HTMLElement){
  const height=this.classList.contains('ProseMirror')?Math.max(24,this.childElementCount*24):48;
  return {left:0,top:0,width:400,height} as DOMRect;
 });
 // 실제 편집기보다 먼저 표시되는 셸과 뒤이어 연결되는 문단을 그린다.
 const draw=(lines:readonly string[]|null)=><FluidComposerBody
  draftText={lines?.join('\n')??'첫 줄\n다음 줄'} editorReady={lines!==null} initialMultiline
  editor={lines===null?null:<div className="ProseMirror" style={{lineHeight:'24px'}}>
   {lines.length?<><blockquote><p>{lines[0]}</p></blockquote>{lines.slice(1).map(line=><p key={line}>{line}</p>)}</>:<p/>}
  </div>}
  options={<button>옵션</button>} actions={<button>전송</button>} attachments={null}/>;
 const v=render(draw(null));
 const row=v.container.querySelector('[data-bb-chat-ui-fluid-row]');
 try{
  expect(row?.getAttribute('data-multiline')).toBe('true');
  v.rerender(draw(['첫 줄','다음 줄']));
  expect(row?.getAttribute('data-multiline')).toBe('true');
  v.rerender(draw([]));
  act(()=>vi.advanceTimersByTime(20));
  expect(row?.getAttribute('data-multiline')).toBe('false');
 }finally{v.unmount();bounds.mockRestore();}
});
// 가로 이동이 클 때도 글을 clip 밖으로 튕기지 않고 후속 입력을 바로 받는다.
it.each([[52,FLUID_COMPOSER_INPUT_EASING],[252,EASE.out]] as const)('keeps the height curve and releases the moving caret from x=%i',(startX,growEase)=>{
 let lines=1;
 const animations:{options:KeyframeAnimationOptions;cancel:ReturnType<typeof vi.fn>}[]=[];
 const bounds=vi.spyOn(HTMLElement.prototype,'getBoundingClientRect').mockImplementation(function(this:HTMLElement){
  const full=this.closest('[data-bb-chat-ui-fluid-row]')?.getAttribute('data-multiline')==='true';
  const editor=this.classList.contains('ProseMirror');
  const x=editor?(full?20:startX):0,y=editor?(full?16:60):0,width=editor?280:400,height=editor?lines*24:this.hasAttribute('data-bb-chat-ui-fluid-content')&&lines>1?lines*24+68:52;
  return {x,y,top:y,left:x,width,height,right:x+width,bottom:y+height,toJSON:()=>({})};
 });
 const animate=vi.fn((_frames:Keyframe[],options:KeyframeAnimationOptions)=>{const cancel=vi.fn();animations.push({options,cancel});return {cancel,playState:'running'} as unknown as Animation;});
 vi.stubGlobal('ResizeObserver',class{observe(){}disconnect(){}});
 Object.defineProperty(HTMLElement.prototype,'animate',{configurable:true,value:animate});
 const draw=(text:string)=><FluidComposerBody draftText={text} editor={<div className="ProseMirror" style={{lineHeight:'24px'}}>{text}</div>} options={<button>+</button>} actions={<button>전송</button>} attachments={null}/>;
 const v=render(draw('한 줄')),editor=v.container.querySelector('.ProseMirror');
 try{
  act(()=>vi.advanceTimersByTime(20));
  lines=3;v.rerender(draw('세 줄'));act(()=>vi.advanceTimersByTime(20));
  expect(v.container.querySelector('[data-bb-chat-ui-fluid-row]')!.getAttribute('data-multiline')).toBe('true');
  expect(v.container.querySelector('[data-bb-chat-ui-fluid-height]')!.getAttribute('data-multiline')).toBe('true');
  expect(animations.at(-1)!.options).toEqual({duration:400,easing:growEase});
  expect(v.container.querySelector('.ProseMirror')).toBe(editor);
  const bubbled=vi.fn();v.container.addEventListener('beforeinput',bubbled);
  const input=new InputEvent('beforeinput',{inputType:'insertText',data:'ㅇ',bubbles:true,cancelable:true});
  editor!.dispatchEvent(input);
  expect(animations.at(-1)!.cancel).toHaveBeenCalled();
  expect(v.container.querySelector<HTMLElement>('[data-bb-chat-ui-fluid-height]')!.style.height).toBe('140px');
  expect(input.defaultPrevented).toBe(false);expect(bubbled).toHaveBeenCalledOnce();
  expect(v.container.querySelector<HTMLElement>('[data-bb-chat-ui-fluid-height]')!.style.transition).toContain('height 400ms');
  lines=1;v.rerender(draw('한 줄'));act(()=>vi.advanceTimersByTime(20));
  expect(v.container.querySelector('[data-bb-chat-ui-fluid-height]')!.getAttribute('data-multiline')).toBe('false');
  expect(animations[0].cancel).toHaveBeenCalled();
  expect(animations.at(-1)!.options).toEqual({duration:150,easing:'ease-out'});
  Object.defineProperty(animate.mock.results.at(-1)!.value,'playState',{value:'finished'});
  editor!.dispatchEvent(new InputEvent('beforeinput',{inputType:'insertText',bubbles:true}));
  expect(v.container.querySelector<HTMLElement>('[data-bb-chat-ui-fluid-height]')!.style.height).toBe('140px');
  lines=3;v.rerender(draw('다시 세 줄'));act(()=>vi.advanceTimersByTime(20));
  const enter=new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true});editor!.dispatchEvent(enter);
  expect(animations.at(-1)!.cancel).toHaveBeenCalled();expect(enter.defaultPrevented).toBe(false);
  lines=1;v.rerender(draw('한 줄'));act(()=>vi.advanceTimersByTime(20));
  v.unmount();expect(animations.at(-1)!.cancel).toHaveBeenCalled();
  const cancels=animations.at(-1)!.cancel.mock.calls.length;editor!.dispatchEvent(new InputEvent('beforeinput',{bubbles:true}));
  expect(animations.at(-1)!.cancel).toHaveBeenCalledTimes(cancels);
 }finally{bounds.mockRestore();delete (HTMLElement.prototype as Partial<HTMLElement>).animate;}
});
// 합성 초안과 옵션을 사용해 입력 영역의 수명을 확인한다.
// 같은 한글 글자를 조합하는 후속 입력은 진행 중인 펼침을 강제 완료하지 않는다.
it.each([true,false])('preserves an in-flight composition transition on phone=%s',phone=>{
 let lines=1;
 const bounds=vi.spyOn(HTMLElement.prototype,'getBoundingClientRect').mockImplementation(function(this:HTMLElement){
  const editor=this.classList.contains('ProseMirror'),full=this.closest('[data-bb-chat-ui-fluid-row]')?.getAttribute('data-multiline')==='true';
  return {x:editor?(full?20:52):0,y:0,left:editor?(full?20:52):0,top:0,width:400,height:editor?lines*24:116} as DOMRect;
 });
 const descriptor=Object.getOwnPropertyDescriptor(HTMLElement.prototype,'animate');
 const animate=vi.fn(()=>({cancel:vi.fn(),playState:'running'}));
 Object.defineProperty(HTMLElement.prototype,'animate',{configurable:true,value:animate});
 vi.stubGlobal('ResizeObserver',class{observe(){}disconnect(){}});
 const draw=(text:string)=><FluidComposerBody phone={phone} draftText={text} editor={<div className="ProseMirror" style={{lineHeight:'24px'}}>{text}</div>} options={<button>+</button>} actions={<button>전송</button>} attachments={null}/>;
 const v=render(draw('슬롯 '));
 try{
  act(()=>vi.advanceTimersByTime(20));
  const editor=v.container.querySelector<HTMLElement>('.ProseMirror')!,height=v.container.querySelector<HTMLElement>('[data-bb-chat-ui-fluid-height]')!;
  act(()=>editor.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true})));
  lines=2;v.rerender(draw('슬롯 ㅎ'));
  const animation=animate.mock.results.at(-1)!.value,transition=height.style.transition,target=height.style.height;
  for(const text of ['호','회']){
   const input=new InputEvent('beforeinput',{inputType:'insertCompositionText',data:text,isComposing:true,bubbles:true,cancelable:true});
   act(()=>editor.dispatchEvent(input));v.rerender(draw(`슬롯 ${text}`));
   expect(input.defaultPrevented).toBe(false);
  }
  if(phone){expect(animation.cancel).not.toHaveBeenCalled();expect(height.style.height).toBe(target);expect(height.style.transition).toBe(transition);}
  else expect(animation.cancel).toHaveBeenCalled();
  // 조합이 끝난 다음 일반 입력·Enter는 기존 즉시 커서 해제 경로를 유지한다.
  act(()=>editor.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true})));
  act(()=>editor.dispatchEvent(new InputEvent('beforeinput',{inputType:'insertText',bubbles:true})));
  expect(animation.cancel).toHaveBeenCalled();expect(height.style.height).toBe('116px');
 }finally{v.unmount();bounds.mockRestore();if(descriptor)Object.defineProperty(HTMLElement.prototype,'animate',descriptor);else delete (HTMLElement.prototype as Partial<HTMLElement>).animate;}
});
const view=(open=false)=><FluidComposerBody panelOpen={open} panel={<div role="region" aria-label="옵션"><button>선택</button></div>} editor={<textarea defaultValue="보존할 초안"/>} options={<button>＋</button>} actions={<button>전송</button>} attachments={null}/>;
// 빈 초안의 접힘과 호스트가 보존·복구한 초안을 같은 입력 노드에서 확인한다.
it('resets a host-cleared draft before the next frame without losing a retained or restored draft',()=>{
 let lines=1;
 const cancel=vi.fn(),animate=vi.fn(()=>({cancel,playState:'running'}));
 const descriptor=Object.getOwnPropertyDescriptor(HTMLElement.prototype,'animate');
 Object.defineProperty(HTMLElement.prototype,'animate',{configurable:true,value:animate});
 vi.stubGlobal('ResizeObserver',class{observe(){}disconnect(){}});
 // 줄 수와 펼침 상태만으로 입력 영역의 배치를 재현한다.
 const bounds=vi.spyOn(HTMLElement.prototype,'getBoundingClientRect').mockImplementation(function(this:HTMLElement){
  const editor=this.classList.contains('ProseMirror'),full=this.closest('[data-bb-chat-ui-fluid-row]')?.getAttribute('data-multiline')==='true';
  return {left:editor?(full?20:52):0,top:0,width:400,height:editor?lines*24:136} as DOMRect;
 });
 // 호스트가 보존하거나 비우거나 복구한 초안만 입력 본문에 전달한다.
 const draw=(text:string,open=false)=><FluidComposerBody draftText={text} panelOpen={open} editor={<div className="ProseMirror" style={{lineHeight:'24px'}}>{text}</div>} options={<button>+</button>} actions={<button>전송</button>} attachments={null}/>;
 const v=render(draw('처음'));
 try{
  act(()=>vi.advanceTimersByTime(20));
  lines=3;v.rerender(draw('보존할\n초안'));act(()=>vi.advanceTimersByTime(20));
  const viewport=v.container.querySelector<HTMLElement>('[data-bb-chat-ui-fluid-height]')!;
  expect(viewport.dataset.multiline).toBe('true');
  const editor=v.container.querySelector('.ProseMirror'),count=animate.mock.calls.length;
  v.rerender(draw('보존할\n초안'));
  expect(viewport.dataset.multiline).toBe('true');
  lines=1;v.rerender(draw(''));
  expect(viewport.dataset.multiline).toBe('false');
  expect(viewport.getAttribute('data-bb-chat-ui-fluid-reset')).toBe('true');
  expect(viewport.style.transition).toBe('none');
  expect(animate).toHaveBeenCalledTimes(count);expect(cancel).toHaveBeenCalled();
  expect(v.container.querySelector('.ProseMirror')).toBe(editor);
  v.rerender(draw('',true));expect(viewport.hasAttribute('data-bb-chat-ui-fluid-reset')).toBe(true);
  v.rerender(draw(''));expect(viewport.hasAttribute('data-bb-chat-ui-fluid-reset')).toBe(true);
  lines=3;v.rerender(draw('보존할\n초안'));act(()=>vi.advanceTimersByTime(20));
  expect(viewport.dataset.multiline).toBe('true');
  expect(viewport.hasAttribute('data-bb-chat-ui-fluid-reset')).toBe(false);
 }finally{v.unmount();bounds.mockRestore();if(descriptor)Object.defineProperty(HTMLElement.prototype,'animate',descriptor);else delete (HTMLElement.prototype as Partial<HTMLElement>).animate;}
});
// 음성 미리보기의 종료를 전송 후 텍스트 초기화로 오인하지 않는지 확인한다.
it('preserves voice exit motion when its preview returns to an empty text draft',()=>{
 vi.stubGlobal('ResizeObserver',class{observe(){}disconnect(){}});
 const v=render(<FluidComposerBody draftText="음성 미리보기" voiceMode editor={<textarea/>} options={null} actions={null} attachments={null}/>);
 v.rerender(<FluidComposerBody draftText="" editor={<textarea/>} options={null} actions={null} attachments={null}/>);
 expect(v.container.querySelector('[data-bb-chat-ui-fluid-height]')!.hasAttribute('data-bb-chat-ui-fluid-reset')).toBe(false);
});
it('releases vertical-only following on further input without cancelling unrelated editor animation',()=>{
 const v=render(view()),input=v.container.querySelector('textarea')!;
 const column=input.closest<HTMLElement>('[data-bb-chat-ui-fluid-editor]')!;
 const content=v.container.querySelector<HTMLElement>('[data-bb-chat-ui-fluid-content]')!;
 const cancel=vi.fn(),unrelated=vi.fn();
 const bounds=vi.spyOn(content,'getBoundingClientRect').mockReturnValue({height:140} as DOMRect);
 Object.defineProperty(column,'getAnimations',{value:()=>[
  {id:FLUID_EDITOR_FOLLOW_ANIMATION,playState:'running',cancel},
  {id:'unrelated',playState:'running',cancel:unrelated},
 ]});
 try{
  const event=new InputEvent('beforeinput',{bubbles:true,cancelable:true,inputType:'insertText'});
  input.dispatchEvent(event);
  expect(cancel).toHaveBeenCalledOnce();expect(unrelated).not.toHaveBeenCalled();
  expect(event.defaultPrevented).toBe(false);
  expect(v.container.querySelector<HTMLElement>('[data-bb-chat-ui-fluid-height]')!.style.height).toBe('140px');
  input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
  expect(cancel).toHaveBeenCalledTimes(2);
 }finally{bounds.mockRestore();}
});
it('preserves the input surface and draft through voice mode without an outer backdrop',()=>{
 const observe=vi.fn();
 vi.stubGlobal('ResizeObserver',class{observe=observe;disconnect(){}});
 const draw=(voiceMode:boolean)=><div data-pane-content=""><FluidComposerBody voiceMode={voiceMode} editor={<textarea defaultValue="보관할 초안"/>} options={null} actions={<button>음성</button>} attachments={null}/></div>;
 const v=render(draw(false));
 const editor=v.container.querySelector('textarea')!;
 const surface=v.container.querySelector('[data-bb-chat-ui-fluid-surface]')!;
 expect(surface).toBeTruthy();
 for(const active of [true,false]) {
  v.rerender(draw(active));act(()=>vi.advanceTimersByTime(20));
  expect(v.container.querySelector('[data-bb-chat-ui-voice-backdrop]')).toBeNull();
  expect(v.container.querySelector('[data-bb-chat-ui-fluid-surface]')).toBe(surface);
  expect(v.container.querySelector('textarea')).toBe(editor);
  expect(editor.value).toBe('보관할 초안');
 }
 expect(observe).not.toHaveBeenCalledWith(v.container.querySelector('[data-pane-content]'));
});
it('keeps the composer surface visible while the slot picker is open',()=>{
 expect(fluidComposerCss).not.toContain('[data-bb-chat-ui-slot-open] [data-bb-chat-ui-fluid-surface] { opacity:0; }');
});
it('keeps fixed slots anchored to the stationary composer',()=>{
 expect(fluidComposerCss).toContain('[data-bb-chat-ui-slot-enabled] { margin-inline:auto; transform:translateY(0);');
 expect(fluidComposerCss).not.toContain('transform:translateY(calc(-2 * var(--bb-slot-row)))');
});
it('moves the real action column into voice mode and cancels its motion for reduced motion and unmount',()=>{
 const oldAnimate=HTMLElement.prototype.animate;
 const animations:{cancel:ReturnType<typeof vi.fn>;frames:Keyframe[];options:KeyframeAnimationOptions}[]=[];
 const bounds=vi.spyOn(HTMLElement.prototype,'getBoundingClientRect').mockImplementation(function(this:HTMLElement){
  const active=this.closest('[data-bb-chat-ui-fluid-row]')?.getAttribute('data-voice-mode')==='true';
  const x=this.hasAttribute('data-bb-chat-ui-fluid-actions')?(active?160:300):0;
  return {x,y:100,top:100,left:x,width:80,height:32,right:x+80,bottom:132,toJSON:()=>({})};
 });
 HTMLElement.prototype.animate=function(frames,options){const a={frames:frames as Keyframe[],options:options as KeyframeAnimationOptions,cancel:vi.fn()};animations.push(a);return {cancel:a.cancel}as unknown as Animation;};
 const draw=(active:boolean)=><FluidComposerBody voiceMode={active} editor={<textarea/>} options={null} actions={<button>음성</button>} attachments={null}/>;
 const v=render(draw(false));
 try{
  const action=v.container.querySelector('[data-bb-chat-ui-fluid-actions]');v.rerender(draw(true));
  expect(v.container.querySelector('[data-voice-mode="true"]')).toBeTruthy();expect(v.container.querySelector('[data-bb-chat-ui-fluid-actions]')).toBe(action);
  expect(animations[0].frames[0]).toEqual({transform:'translate(140px, 0px)'});
  expect(animations[0].options).toEqual({duration:320,easing:EASE.out});
  reduced=true;act(()=>{for(const listener of listeners)listener();});expect(animations[0].cancel).toHaveBeenCalled();
  v.unmount();expect(listeners.size).toBe(0);
 }finally{bounds.mockRestore();HTMLElement.prototype.animate=oldAnimate;v.unmount();}
});
// 옵션 필을 실제 입력 밖에 필요할 때만 만들고 입력 노드는 유지한다.
it('mounts options above the input without hiding or replacing the editor',()=>{
 const v=render(view());const editor=v.container.querySelector('textarea')!;
 expect(v.queryByRole('region',{name:'옵션'})).toBeNull();
 v.rerender(view(true));const panel=v.container.querySelector('[data-bb-chat-ui-fluid-panel-layer]')!;
 expect(v.container.querySelector('textarea')).toBe(editor);
 expect(v.container.querySelector('[data-bb-chat-ui-fluid-input]')!.hasAttribute('hidden')).toBe(false);
 expect(v.container.querySelector('[data-bb-chat-ui-fluid-input]')!.hasAttribute('inert')).toBe(false);
 const viewport=v.container.querySelector('[data-bb-chat-ui-fluid-height]')!;
 expect(viewport.contains(panel)).toBe(false);expect(viewport.getAttribute('data-bb-chat-ui-fluid-view')).toBe('input');
 expect(panel.compareDocumentPosition(viewport)&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
 v.rerender(view());expect(panel.isConnected).toBe(true);expect(panel.hasAttribute('inert')).toBe(true);
 expect(v.queryByRole('region',{name:'옵션'})).toBeNull();
 act(()=>vi.advanceTimersByTime(320));expect(panel.isConnected).toBe(false);expect(v.container.querySelector('textarea')).toBe(editor);expect(editor.value).toBe('보존할 초안');
});
// 빠르게 닫고 다시 열어도 새 필 목록과 원래 입력이 남는지 확인한다.
it('reopens the pill tray without a stale closing timer or a replacement editor',()=>{
 const v=render(view());v.rerender(view(true));const panel=v.container.querySelector('[data-bb-chat-ui-fluid-panel-layer]')!;
 const editor=v.container.querySelector('textarea');
 v.rerender(view());expect(panel.isConnected).toBe(true);act(()=>vi.advanceTimersByTime(120));v.rerender(view(true));
 const reopened=v.container.querySelector('[data-bb-chat-ui-fluid-panel-layer]')!;
 act(()=>vi.advanceTimersByTime(500));expect(reopened.isConnected).toBe(true);expect(reopened.hasAttribute('inert')).toBe(false);expect(v.container.querySelector('textarea')).toBe(editor);
});
it('removes the outgoing menu immediately with reduced motion enabled',()=>{
 const v=render(view(true));reduced=true;v.rerender(view());expect(v.container.querySelector('[data-bb-chat-ui-fluid-panel-layer]')).toBeNull();
});
// 동작 줄이기는 열린 상태를 바꾸지 않고 해제 때 모든 자체 자원을 정리한다.
it('preserves the open tray on reduced motion changes and releases local resources on unmount',()=>{
 const v=render(view(true));act(()=>vi.advanceTimersByTime(20));
 reduced=true;act(()=>{for(const listener of [...listeners])listener();});
 expect(v.container.querySelector('[data-bb-chat-ui-fluid-panel-layer]')).not.toBeNull();v.rerender(view());
 expect(v.container.querySelector('[data-bb-chat-ui-fluid-panel-layer]')).toBeNull();
 v.unmount();expect(listeners.size).toBe(0);expect(vi.getTimerCount()).toBe(0);
});
// 필 퇴장만 기다리고 컴포저 해제 때 예약과 리스너를 제거한다.
it('retains the tray for its exit and cleans up on unmount',()=>{
 const v=render(view(true));act(()=>vi.advanceTimersByTime(20));v.rerender(view());expect(vi.getTimerCount()).toBe(1);v.unmount();expect(listeners.size).toBe(0);expect(vi.getTimerCount()).toBe(0);
});
it('keeps native wheel scrolling inside the composer without blocking zoom and removes its listener on unmount',()=>{
 const v=render(view()),host=v.container,viewport=host.querySelector('[data-bb-chat-ui-fluid-height]')!,editor=host.querySelector('textarea')!;
 const parentWheel=vi.fn();host.addEventListener('wheel',parentWheel);
 editor.style.overflowY='auto';Object.defineProperties(editor,{clientHeight:{value:100},scrollHeight:{value:500}});editor.scrollTop=100;
 const scroll=new WheelEvent('wheel',{bubbles:true,cancelable:true,deltaY:120});editor.dispatchEvent(scroll);
 expect(parentWheel).not.toHaveBeenCalled();expect(scroll.defaultPrevented).toBe(false);
 editor.dispatchEvent(new WheelEvent('wheel',{bubbles:true,ctrlKey:true}));expect(parentWheel).toHaveBeenCalledTimes(1);
 v.unmount();host.append(viewport);viewport.dispatchEvent(new WheelEvent('wheel',{bubbles:true}));
 expect(parentWheel).toHaveBeenCalledTimes(2);host.removeEventListener('wheel',parentWheel);
});
it('blocks wheel chaining from short input, editor edges, and composer padding',()=>{
 const v=render(view()),viewport=v.container.querySelector('[data-bb-chat-ui-fluid-height]')!,editor=v.container.querySelector('textarea')!,parent=vi.fn();v.container.addEventListener('wheel',parent);
 const wheel=(target:Element,deltaY:number)=>{const e=new WheelEvent('wheel',{bubbles:true,cancelable:true,deltaY});target.dispatchEvent(e);return e;};
 expect(wheel(editor,80).defaultPrevented).toBe(true);expect(wheel(viewport,-80).defaultPrevented).toBe(true);
 editor.style.overflowY='auto';Object.defineProperties(editor,{clientHeight:{value:100},scrollHeight:{value:500}});
 editor.scrollTop=0;expect(wheel(editor,-80).defaultPrevented).toBe(true);
 editor.scrollTop=400;expect(wheel(editor,80).defaultPrevented).toBe(true);
 editor.scrollTop=100;expect(wheel(editor,80).defaultPrevented).toBe(false);expect(parent).not.toHaveBeenCalled();
});
it('contains input touch gestures while preserving inner scrolling, pinch and cleanup',()=>{
 const v=render(view()),viewport=v.container.querySelector('[data-bb-chat-ui-fluid-height]')!,editor=v.container.querySelector('textarea')!,parent=vi.fn();v.container.addEventListener('touchmove',parent);
 const touch=(type:string,y:number,count=1)=>{const e=new TouchEvent(type,{bubbles:true,cancelable:true,touches:Array.from({length:count},(_,i)=>({clientX:30+i*20,clientY:y}) as Touch)});editor.dispatchEvent(e);return e;};
 touch('touchstart',200);expect(touch('touchmove',180).defaultPrevented).toBe(true);
 editor.style.overflowY='auto';Object.defineProperties(editor,{clientHeight:{value:100},scrollHeight:{value:500}});editor.scrollTop=100;
 expect(touch('touchmove',160).defaultPrevented).toBe(false);editor.scrollTop=400;expect(touch('touchmove',140).defaultPrevented).toBe(true);expect(parent).not.toHaveBeenCalled();
 touch('touchstart',180,2);expect(touch('touchmove',160,2).defaultPrevented).toBe(false);expect(parent).toHaveBeenCalledTimes(1);
 v.unmount();v.container.append(viewport);touch('touchstart',160);expect(touch('touchmove',140).defaultPrevented).toBe(false);expect(parent).toHaveBeenCalledTimes(2);
});

// 원격 입력·caret 회귀 검증을 현재 400ms 높이 규격으로 유지한다.
it('starts the full-width layout and its transition in the input commit before another animation frame',()=>{
 let lines=1;
 const bounds=vi.spyOn(HTMLElement.prototype,'getBoundingClientRect').mockImplementation(function(this:HTMLElement){
  const editor=this.classList.contains('ProseMirror'),full=this.closest('[data-bb-chat-ui-fluid-row]')?.getAttribute('data-multiline')==='true';
  const x=editor?(full?20:52):0,y=editor?(full?16:lines>1?48:60):0;
  return {x,y,left:x,top:y,width:400,height:editor?lines*24:136} as DOMRect;
 });
 const descriptor=Object.getOwnPropertyDescriptor(HTMLElement.prototype,'animate');
 const animate=vi.fn(()=>({cancel:vi.fn(),playState:'running'}));
 Object.defineProperty(HTMLElement.prototype,'animate',{configurable:true,value:animate});
 vi.stubGlobal('ResizeObserver',class{observe(){}disconnect(){}});
 const draw=(text:string)=><FluidComposerBody draftText={text} editor={<div className="ProseMirror" style={{lineHeight:'24px'}}>{text}</div>} options={<button>+</button>} actions={<button>전송</button>} attachments={null}/>;
 const v=render(draw('한 줄'));
 try{
  act(()=>vi.advanceTimersByTime(20));
  const editor=v.container.querySelector('.ProseMirror');
  const before=new InputEvent('beforeinput',{inputType:'insertText',data:'ㅇ',bubbles:true,cancelable:true});
  editor!.dispatchEvent(before);
  lines=2;v.rerender(draw('줄 경계를 넘는 입력'));
  // No rAF/timer advance: the narrow wrapped layout must never reach paint.
  expect(v.container.querySelector('[data-bb-chat-ui-fluid-row]')!.getAttribute('data-multiline')).toBe('true');
  expect(v.container.querySelector('.ProseMirror')).toBe(editor);
  expect(before.defaultPrevented).toBe(false);
  expect(animate).toHaveBeenLastCalledWith([{transform:'translate(32px, 0px)'},{transform:'translate(0, 0)'}],{duration:400,easing:FLUID_COMPOSER_INPUT_EASING});
 }finally{
  v.unmount();bounds.mockRestore();
  if(descriptor)Object.defineProperty(HTMLElement.prototype,'animate',descriptor);
  else delete (HTMLElement.prototype as Partial<HTMLElement>).animate;
 }
});

// 원격 입력·caret 회귀 검증을 현재 400ms 높이 규격으로 유지한다.
it('moves the real focused editor with the input height curve without replacing its selection',()=>{
 let lines=1;
 const bounds=vi.spyOn(HTMLElement.prototype,'getBoundingClientRect').mockImplementation(function(this:HTMLElement){
  const editor=this.classList.contains('ProseMirror'),full=this.closest('[data-bb-chat-ui-fluid-row]')?.getAttribute('data-multiline')==='true';
  const x=editor?(full?20:52):0,y=editor?(full?16:60):0;
  return {x,y,left:x,top:y,width:400,height:editor?lines*24:136} as DOMRect;
 });
 const oldAnimate=HTMLElement.prototype.animate,animate=vi.fn(()=>({cancel:vi.fn(),playState:'running'}));
 Object.defineProperty(HTMLElement.prototype,'animate',{configurable:true,value:animate});
 vi.stubGlobal('ResizeObserver',class{observe(){}disconnect(){}});
 const draw=(text:string)=><FluidComposerBody draftText={text} editor={<div className="ProseMirror" contentEditable suppressContentEditableWarning style={{lineHeight:'24px'}}>{text}</div>} options={<button>+</button>} actions={<button>전송</button>} attachments={null}/>;
 const v=render(draw('첫 줄'));
 try{
  act(()=>vi.advanceTimersByTime(20));const editor=v.container.querySelector<HTMLElement>('.ProseMirror')!;editor.focus();
  const selection=document.getSelection()!;selection.selectAllChildren(editor);selection.collapseToEnd();
  lines=2;v.rerender(draw('첫 줄\n다음 줄'));
  act(()=>vi.advanceTimersByTime(20));
  expect(v.container.querySelector('[data-bb-chat-ui-fluid-height]')!.getAttribute('data-multiline')).toBe('true');
  expect(animate).toHaveBeenLastCalledWith([{transform:'translate(32px, 0px)'},{transform:'translate(0, 0)'}],{duration:400,easing:FLUID_COMPOSER_INPUT_EASING});
  expect(document.activeElement).toBe(editor);
  expect(editor.contains(selection.anchorNode)).toBe(true);expect(v.container.querySelector('.ProseMirror')).toBe(editor);
 }finally{v.unmount();bounds.mockRestore();if(oldAnimate)Object.defineProperty(HTMLElement.prototype,'animate',{configurable:true,value:oldAnimate});else delete (HTMLElement.prototype as Partial<HTMLElement>).animate;}
});

// 원격 입력·caret 회귀 검증을 현재 400ms 높이 규격으로 유지한다.
it('hides the phone caret only while the editor column slides into its new layout',()=>{
 let lines=1;
 const bounds=vi.spyOn(HTMLElement.prototype,'getBoundingClientRect').mockImplementation(function(this:HTMLElement){
  const editor=this.classList.contains('ProseMirror'),full=this.closest('[data-bb-chat-ui-fluid-row]')?.getAttribute('data-multiline')==='true';
  const x=editor?(full?20:52):0,y=editor?(full?16:60):0;
  return {x,y,left:x,top:y,width:400,height:editor?lines*24:136} as DOMRect;
 });
 const animations:Animation[]=[];
 const oldAnimate=HTMLElement.prototype.animate;
 Object.defineProperty(HTMLElement.prototype,'animate',{configurable:true,value:vi.fn(()=>{const a={cancel:vi.fn(),playState:'running',onfinish:null,oncancel:null} as unknown as Animation;animations.push(a);return a;})});
 vi.stubGlobal('ResizeObserver',class{observe(){}disconnect(){}});
 const draw=(text:string)=><FluidComposerBody draftText={text} editor={<div className="ProseMirror" style={{lineHeight:'24px'}}>{text}</div>} options={<button>+</button>} actions={<button>전송</button>} attachments={null}/>;
 const v=render(draw('첫 줄'));
 try{
  act(()=>vi.advanceTimersByTime(20));
  const column=v.container.querySelector('[data-bb-chat-ui-fluid-editor]')!;
  expect(column.hasAttribute('data-bb-chat-ui-fluid-moving')).toBe(false);
  lines=2;v.rerender(draw('첫 줄\n다음 줄'));
  expect(column.hasAttribute('data-bb-chat-ui-fluid-moving')).toBe(true);
  act(()=>{animations.at(-1)!.onfinish?.call(animations.at(-1)!,{} as AnimationPlaybackEvent);});
  expect(column.hasAttribute('data-bb-chat-ui-fluid-moving')).toBe(false);
 }finally{v.unmount();bounds.mockRestore();Object.defineProperty(HTMLElement.prototype,'animate',{configurable:true,value:oldAnimate});}
});

// 원격 입력·caret 회귀 검증을 현재 400ms 높이 규격으로 유지한다.
it('makes the moving caret transparent on phone only',()=>{
 expect(fluidComposerCss).toContain('[data-bb-chat-ui-fluid-composer][data-bb-composer-device="phone"] [data-bb-chat-ui-fluid-editor][data-bb-chat-ui-fluid-moving] .ProseMirror { caret-color:transparent; }');
 expect(fluidComposerCss).not.toMatch(/(^|\n)\[data-bb-chat-ui-fluid-editor\]\[data-bb-chat-ui-fluid-moving\]/);
});

it('keeps the phone editor at 16px to prevent iPhone focus zoom',()=>{
 expect(fluidComposerCss).toContain('[data-bb-chat-ui-fluid-composer][data-bb-composer-device="phone"] [data-promptbox-editor-scroll] { font-size:16px; }');
});

it('does not reserve phone bottom space when Agentation is present',()=>{
 expect(fluidComposerCss).not.toContain('data-agentation-root');
 expect(fluidComposerCss).not.toContain('data-agentation-toolbar');
 expect(fluidComposerCss).not.toMatch(/padding-block-end:\s*2\.75rem/);
});

it.each(['phone','desktop'])('keeps %s sizing when a replaced bundle restores the opposite document device marker',device=>{
 const root=document.documentElement,previous=root.getAttribute('data-bb-chat-ui-root-device');
 root.setAttribute('data-bb-chat-ui-root-device',device==='phone'?'desktop':'phone');
 const stop=injectFluidComposer(document);
 const v=render(<form data-bb-chat-ui-fluid-composer="" data-bb-composer-device={device}><FluidComposerBody editor={<div data-promptbox-editor-scroll=""><div className="ProseMirror"/></div>} options={null} actions={null} attachments={null}/></form>);
 try{
  const row=v.container.querySelector('[data-bb-chat-ui-fluid-row]')!,scroll=v.container.querySelector('[data-promptbox-editor-scroll]')!;
  expect(getComputedStyle(row).minHeight).toBe(device==='phone'?'52px':'48px');
  expect(getComputedStyle(scroll).fontSize).toBe(device==='phone'?'16px':'14px');
 }finally{v.unmount();stop();if(previous===null)root.removeAttribute('data-bb-chat-ui-root-device');else root.setAttribute('data-bb-chat-ui-root-device',previous);}
});

// 여러 줄 commit을 그리기 전에 목표 높이도 함께 바꾸고 뒤따른 ResizeObserver가 모션을 재시작하지 않는다.
it('sets the expanded height in the multiline commit before a delayed resize delivery',()=>{
 let lines=1;
 const observers:{callback:ResizeObserverCallback;targets:Element[]}[]=[];
 vi.stubGlobal('ResizeObserver',class{
  state:{callback:ResizeObserverCallback;targets:Element[]};
  constructor(callback:ResizeObserverCallback){this.state={callback,targets:[]};observers.push(this.state);}
  observe(target:Element){this.state.targets.push(target);}disconnect(){}
 });
 const heights=vi.spyOn(HTMLElement.prototype,'offsetHeight','get').mockImplementation(function(this:HTMLElement){return this.hasAttribute('data-bb-chat-ui-fluid-content')?(this.querySelector('[data-multiline="true"]')?lines*24+68:52):lines*24;});
 const bounds=vi.spyOn(HTMLElement.prototype,'getBoundingClientRect').mockImplementation(function(this:HTMLElement){const editor=this.classList.contains('ProseMirror'),h=editor?lines*24:this.offsetHeight;return{left:0,top:0,x:0,y:0,width:this.hasAttribute('data-bb-chat-ui-fluid-options')||this.hasAttribute('data-bb-chat-ui-fluid-actions')?36:400,height:h,bottom:h,right:400} as DOMRect;});
 const draw=(text:string)=><FluidComposerBody draftText={text} editor={<div className="ProseMirror" style={{lineHeight:'24px'}}>{text}</div>} options={null} actions={<button>전송</button>} attachments={null}/>;
 const v=render(draw('한 줄'));
 try{
  act(()=>vi.advanceTimersByTime(20));
  const editor=v.container.querySelector('.ProseMirror'),viewport=v.container.querySelector<HTMLElement>('[data-bb-chat-ui-fluid-height]')!,content=v.container.querySelector<HTMLElement>('[data-bb-chat-ui-fluid-content]')!;
  expect(viewport.style.height).toBe('52px');lines=2;v.rerender(draw('첫 줄\n다음 줄'));
  expect(viewport.getAttribute('data-multiline')).toBe('true');expect(content.offsetHeight).toBe(116);
  expect(viewport.style.height).toBe('116px');expect(viewport.style.transition).toContain('height 400ms');
  const transition=viewport.style.transition,resize=observers.find(observer=>observer.targets.includes(content))!;
  act(()=>resize.callback([{target:content,borderBoxSize:[{blockSize:116}]}] as unknown as ResizeObserverEntry[],{} as ResizeObserver));
  expect(viewport.style.height).toBe('116px');expect(viewport.style.transition).toBe(transition);expect(v.container.querySelector('.ProseMirror')).toBe(editor);
 }finally{v.unmount();heights.mockRestore();bounds.mockRestore();}
});

// 실제 iPhone 기록: composition 없이 deleteContentBackward → insertText가 연달아 들어온다.
// 삭제 중간의 초안으로 접었다 다시 펴지 않고, 최종 입력을 기존 layout frame에서 판정한다.
it.each([true,false])('coalesces the iPhone native replacement layout on phone=%s',phone=>{
 let lines=1;
 const bounds=vi.spyOn(HTMLElement.prototype,'getBoundingClientRect').mockImplementation(function(this:HTMLElement){
  const editor=this.classList.contains('ProseMirror'),full=this.closest('[data-bb-chat-ui-fluid-row]')?.getAttribute('data-multiline')==='true';
  const h=editor?lines*24:full?92:52;
  return {left:editor?(full?20:52):0,top:0,x:0,y:0,width:400,height:h,right:400,bottom:h} as DOMRect;
 });
 const descriptor=Object.getOwnPropertyDescriptor(HTMLElement.prototype,'animate');
 const animate=vi.fn(()=>({cancel:vi.fn(),playState:'running'}));
 Object.defineProperty(HTMLElement.prototype,'animate',{configurable:true,value:animate});
 vi.stubGlobal('ResizeObserver',class{observe(){}disconnect(){}});
 const draw=(text:string)=><FluidComposerBody phone={phone} draftText={text} draftEditVersion={text.length} editor={<div className="ProseMirror" style={{lineHeight:'24px'}}>{text}</div>} options={<button>+</button>} actions={<button>전송</button>} attachments={null}/>;
 const v=render(draw('슬롯 '));
 try{
  act(()=>vi.advanceTimersByTime(20));lines=2;v.rerender(draw('슬롯 ㅎ'));
  const editor=v.container.querySelector<HTMLElement>('.ProseMirror')!,row=v.container.querySelector('[data-bb-chat-ui-fluid-row]')!;
  const expanding=animate.mock.results.at(-1)!.value;
  for(const syllable of ['호','회']){
   const remove=new InputEvent('beforeinput',{inputType:'deleteContentBackward',bubbles:true,cancelable:true});
   act(()=>editor.dispatchEvent(remove));lines=1;v.rerender(draw('슬롯 '));
   expect(row.getAttribute('data-multiline')).toBe(phone?'true':'false');expect(remove.defaultPrevented).toBe(false);
   const insert=new InputEvent('beforeinput',{inputType:'insertText',data:syllable,bubbles:true,cancelable:true});
   act(()=>editor.dispatchEvent(insert));lines=2;v.rerender(draw(`슬롯 ${syllable}`));
   act(()=>vi.advanceTimersByTime(20));expect(row.getAttribute('data-multiline')).toBe('true');expect(insert.defaultPrevented).toBe(false);
  }
  if(phone)expect(expanding.cancel).not.toHaveBeenCalled();else expect(expanding.cancel).toHaveBeenCalled();
  expect(v.container.querySelector('.ProseMirror')).toBe(editor);
  // 실제 삭제로 한 줄이 되면 기존 예약 frame에서 바로 접힌다. 추가 타이머가 필요 없다.
  act(()=>editor.dispatchEvent(new InputEvent('beforeinput',{inputType:'deleteContentBackward',bubbles:true})));
  lines=1;v.rerender(draw('슬롯 '));act(()=>vi.advanceTimersByTime(20));expect(row.getAttribute('data-multiline')).toBe('false');
 }finally{v.unmount();bounds.mockRestore();if(descriptor)Object.defineProperty(HTMLElement.prototype,'animate',descriptor);else delete (HTMLElement.prototype as Partial<HTMLElement>).animate;}
});

it('keeps a wrapped composer expanded while Korean IME composition temporarily fits on one line',()=>{
 let lines=2;
 const bounds=vi.spyOn(HTMLElement.prototype,'getBoundingClientRect').mockImplementation(function(this:HTMLElement){
  const editor=this.classList.contains('ProseMirror'),full=this.closest('[data-bb-chat-ui-fluid-row]')?.getAttribute('data-multiline')==='true';
  return {left:0,top:0,x:0,y:0,width:400,height:editor?lines*24:full?lines*24+68:52,right:400,bottom:116} as DOMRect;
 });
 vi.stubGlobal('ResizeObserver',class{observe(){}disconnect(){}});
 const draw=(text:string)=><FluidComposerBody draftText={text} editor={<div className="ProseMirror">{text}</div>} options={<button>+</button>} actions={<button>전송</button>} attachments={null}/>;
 const view=render(draw('슬롯 ㅎ'));
 try{
  act(()=>vi.advanceTimersByTime(20));
  const editor=view.container.querySelector<HTMLElement>('.ProseMirror')!,row=view.container.querySelector('[data-bb-chat-ui-fluid-row]')!;
  expect(row.getAttribute('data-multiline')).toBe('true');
  act(()=>editor.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true})));
  lines=1;view.rerender(draw('슬롯 호'));
  expect(row.getAttribute('data-multiline')).toBe('true');
  act(()=>editor.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true})));
  act(()=>vi.advanceTimersByTime(20));
  expect(row.getAttribute('data-multiline')).toBe('false');
 }finally{view.unmount();bounds.mockRestore();}
});

// 메뉴가 사라진 직후 원래 필이 순간 노출되지 않도록 마지막 복귀까지 tray 수명을 유지한다.
it('keeps the closing tray until the last original pill has returned',()=>{
 const ui=(open:boolean)=><div data-promptbox-shell=""><div data-bb-chat-ui-info-bar=""><button>Goal</button><button>Diff</button></div><FluidComposerBody panelOpen={open} panel={<div role="menu"><button role="menuitem">Attach</button><button role="menuitem">Plan</button></div>} editor={<textarea defaultValue="보존할 초안"/>} options={<button>+</button>} actions={null} attachments={null}/></div>;
 const v=render(ui(true));act(()=>vi.advanceTimersByTime(20));v.rerender(ui(false));
 const count=v.container.querySelectorAll('[data-bb-chat-ui-fluid-panel-layer] [role=menuitem]').length;
 expect(count).toBe(2);
 const menuExit=200+(count-1)*45;
 act(()=>vi.advanceTimersByTime(menuExit));
 expect(v.container.querySelector('[data-bb-chat-ui-fluid-panel-layer]')).not.toBeNull();
 act(()=>vi.advanceTimersByTime(504));expect(v.container.querySelector('[data-bb-chat-ui-fluid-panel-layer]')).not.toBeNull();
 act(()=>vi.advanceTimersByTime(1));expect(v.container.querySelector('[data-bb-chat-ui-fluid-panel-layer]')).toBeNull();
 v.unmount();expect(vi.getTimerCount()).toBe(0);
});

// 원래 필이 복귀하는 도중 동작 줄이기를 켜도 숨김 소유권이 남지 않는다.
it('ends the original-pill return immediately when reduced motion is enabled',()=>{
 const ui=(open:boolean)=><div data-promptbox-shell=""><div data-bb-chat-ui-info-bar=""><button>Goal</button><button>Diff</button></div>{view(open)}</div>;
 const v=render(ui(true));act(()=>vi.advanceTimersByTime(20));v.rerender(ui(false));
 act(()=>vi.advanceTimersByTime(300));expect(v.container.querySelector('[data-bb-chat-ui-fluid-panel-layer]')).not.toBeNull();
 reduced=true;act(()=>{for(const listener of [...listeners])listener();});
 expect(v.container.querySelector('[data-bb-chat-ui-fluid-panel-layer]')).toBeNull();
 v.unmount();expect(listeners.size).toBe(0);expect(vi.getTimerCount()).toBe(0);
});

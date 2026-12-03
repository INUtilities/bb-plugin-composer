// @vitest-environment jsdom
import {afterEach, beforeEach, expect, it, vi} from 'vitest';
import {act, cleanup, fireEvent, screen, waitFor, within} from '@testing-library/react';
import {renderSlot} from '@get-bb/plugin-sdk/testing/app';
import {useComposer} from '@get-bb/plugin-sdk/app';
import type {ComposerMention, ExperimentalComposerRendererApi, PluginBrowserBbSdk} from '@get-bb/plugin-sdk/app';
import type {Editor} from '@tiptap/core';
import {useLayoutEffect} from 'react';
import {Composer} from '../app';
import * as serialization from '../composer/src/editor/prompt-editor-serialization';

beforeEach(() => vi.stubGlobal('matchMedia', (media: string) => ({media, matches: false, onchange: null, addEventListener(){}, removeEventListener(){}, addListener(){}, removeListener(){}, dispatchEvent(){return true;}})));
afterEach(() => {cleanup(); vi.unstubAllGlobals();});

// BB를 대신하는 합성 초안과 전송 콜백으로 독립 슬롯을 연다.
function mount(text = '보관할 초안', mentions: ComposerMention[] = [], callRpc?: PluginBrowserBbSdk['plugins']['callRpc'], component = Composer) {
 const run = vi.fn();
 const scope = {kind: 'thread', threadId: 'thr_standalone_fixture'} as const;
 const renderer: ExperimentalComposerRendererApi = {
  key:'standalone-fluid-test', inputLocked:false, focusComposerShortcut:null, decorationSources:[],
  view:{scope, layout:'expanded', draft:{text, isEmpty:!text, attachmentCount:0}, run:{isRunning:false,isSubmitting:false}},
  input:{surface:'thread', autoFocus:false, mentionTriggers:[], commandTriggers:[], resolveMentionLink:()=>null, mentionMenuPlacement:'top',
   promptActions:[{kind:'goal',text:'/goal '}],
   submission:{enter:{kind:'send',requiresInput:true,shortcut:{ariaKeyshortcuts:'Enter',label:'Enter'},run},modifier:null,showModifierInMenu:false}},
  threadLinks:{parse:()=>null,cached:()=>null,resolve:async()=>{}}, clipboard:{readMessage:()=>null,readMessageImage:async()=>new File([],'unused')},
  dispatchAppCommandKey:()=>false, showError:vi.fn(), attachmentSrc:()=>'',
 };
 return {run, mounted:renderSlot({component},{},{composer:{scope,text,mentions},composerRenderer:renderer,sdk:callRpc?{plugins:{callRpc}}:undefined})};
}

it('serializes and publishes a blockquote paste once with trimmed draft text', async () => {
 const original = '\n\n@design.ts\n\n';
 const mention: ComposerMention = {
  kind:'path', source:'workspace', entryKind:'file', path:'design.ts', label:'design.ts', from:2, to:12,
 };
 const publish = vi.fn<ReturnType<typeof useComposer>['replace']>();
 function ObservedComposer() {
  const composer = useComposer();
  useLayoutEffect(() => {
   const replace = composer.replace;
   const spy = vi.spyOn(composer, 'replace').mockImplementation(next => {
    publish(next);
    replace(next);
   });
   return () => {spy.mockRestore();};
  }, [composer]);
  return <Composer />;
 }

 const {mounted} = mount(original, [mention], undefined, ObservedComposer);
 const serialize = vi.spyOn(serialization, 'promptEditorValueFromDoc');
 try {
  const element = mounted.container.querySelector<HTMLElement & {editor: Editor}>('.ProseMirror');
  if (!element) throw new Error('Composer editor did not mount');
  const {editor} = element;
  const html = '<blockquote><p>Quote line<br>second line</p></blockquote><p><br></p>';
  const pasteAllowed = fireEvent.paste(element, {
   clipboardData: {getData: (type: string) => type === 'text/html' ? html : ''},
  });

  const text = '> Quote line\n> second line\n\n\n@design.ts';
  const from = text.indexOf('@design.ts');
  const mentions = [{...mention, from, to: text.length}];
  expect(pasteAllowed).toBe(false);
  expect(mounted.inspection.composer.draft).toMatchObject({text, mentions});
  expect({serializations: serialize.mock.calls.length, publications: publish.mock.calls}).toEqual({
   serializations: 1,
   publications: [[{text, mentions}]],
  });
  expect(serialize.mock.results[0]?.value).toEqual({text:`${text}\n\n`, mentions});
  await waitFor(() => expect(document.activeElement).toBe(element));

  act(() => {expect(editor.commands.undo()).toBe(true);});
  expect(mounted.inspection.composer.draft).toMatchObject({text:original, mentions:[mention]});
 } finally {
  serialize.mockRestore();
  mounted.unmount();
 }
});

it('installs Fluid only while the standalone composer is mounted and restores prior root state', async () => {
 const attr='data-bb-chat-ui-fluid-mode';
 expect(document.getElementById('bb-chat-ui-fluid-composer')).toBeNull();
 document.documentElement.setAttribute(attr,'prior-owner');
 const {mounted}=mount();
 try {
  await waitFor(()=>expect(mounted.container.querySelector('.ProseMirror')).toBeTruthy());
  expect(document.documentElement.getAttribute(attr)).toBe('');
  expect(document.documentElement.getAttribute('data-bb-chat-ui-root-device')).toBe('desktop');
  expect(mounted.container.querySelector('[data-bb-chat-ui-fluid-composer]')).toBeTruthy();
  expect(document.querySelectorAll('#bb-chat-ui-fluid-composer')).toHaveLength(1);
 } finally {mounted.unmount();}
 await Promise.resolve();
 expect(document.getElementById('bb-chat-ui-fluid-composer')).toBeNull();
 expect(document.documentElement.getAttribute(attr)).toBe('prior-owner');
 document.documentElement.removeAttribute(attr);
});

it('keeps the mounted editor and draft through standalone options and only calls the fixture send action', async () => {
 const {mounted,run}=mount();
 try {
  await waitFor(()=>expect(mounted.container.querySelector('.ProseMirror')).toBeTruthy());
  const editor=mounted.container.querySelector<HTMLElement>('.ProseMirror')!;
  fireEvent.click(screen.getByRole('button',{name:'Prompt actions'}));
  await screen.findByRole('region',{name:'컴포저 옵션'});
  fireEvent.keyDown(document.activeElement!,{key:'Escape'});
  await waitFor(()=>expect(mounted.container.querySelector('[data-bb-chat-ui-fluid-composer]')?.getAttribute('data-bb-chat-ui-fluid-view')).toBe('input'));
  expect(mounted.container.querySelector('.ProseMirror')).toBe(editor);
  expect(mounted.inspection.composer.text).toBe('보관할 초안');
  fireEvent.keyDown(editor,{key:'Enter'});
  await waitFor(()=>expect(run).toHaveBeenCalledTimes(1));
 } finally {mounted.unmount();}
});

// 최초 자식 layout effect가 CSS 없는 높이를 저장하면 첫 paint 뒤 접히는 결함을 막는다.
it.each([false,true])('styles the real renderer before its first height measurement (phone=%s)', async phone => {
 vi.stubGlobal('matchMedia',(media:string)=>({media,matches:phone && ['(hover: none)','(pointer: coarse)','(any-pointer: coarse)'].includes(media),onchange:null,addEventListener(){},removeEventListener(){},addListener(){},removeListener(){},dispatchEvent(){return true;}}));
 const reads:{styled:boolean;device:string|null}[]=[];
 const original=Object.getOwnPropertyDescriptor(HTMLElement.prototype,'offsetHeight')!.get!;
 const height=vi.spyOn(HTMLElement.prototype,'offsetHeight','get').mockImplementation(function(this:HTMLElement){
  if(!this.hasAttribute('data-bb-chat-ui-fluid-content'))return original.call(this) as number;
  const styled=!!document.getElementById('bb-chat-ui-fluid-composer');
  const device=this.closest('form')?.getAttribute('data-bb-composer-device')??null;
  reads.push({styled,device});
  return styled?(device==='phone'?52:48):148;
 });
 const {mounted}=mount('');
 try{
  await waitFor(()=>expect(mounted.container.querySelector('.ProseMirror')).toBeTruthy());
  expect(reads.length).toBeGreaterThan(0);
  expect(reads.every(read=>read.styled)).toBe(true);
  expect(reads[0].device).toBe(phone?'phone':'desktop');
  expect(mounted.container.querySelector<HTMLElement>('[data-bb-chat-ui-fluid-height]')!.style.height).toBe(phone?'52px':'48px');
 }finally{mounted.unmount();height.mockRestore();}
});

it('shares styles with peers and installs them again after renderer deselection', async()=>{
 const a=mount(''),b=mount('');
 try{
  await waitFor(()=>expect(b.mounted.container.querySelector('.ProseMirror')).toBeTruthy());
  const style=document.getElementById('bb-chat-ui-fluid-composer');
  expect(document.querySelectorAll('#bb-chat-ui-fluid-composer')).toHaveLength(1);
  a.mounted.unmount();expect(document.getElementById('bb-chat-ui-fluid-composer')).toBe(style);
  b.mounted.unmount();expect(document.getElementById('bb-chat-ui-fluid-composer')).toBeNull();
  const c=mount('');
  try{await waitFor(()=>expect(c.mounted.container.querySelector('.ProseMirror')).toBeTruthy());expect(document.querySelectorAll('#bb-chat-ui-fluid-composer')).toHaveLength(1);}finally{c.mounted.unmount();}
  expect(document.getElementById('bb-chat-ui-fluid-composer')).toBeNull();
 }finally{a.mounted.unmount();b.mounted.unmount();}
});

// 저장한 멘션을 카드로 표시하고 사용자의 기호와 비인용 멘션을 보존한다.
it('shows cards for explicit quote mentions while literal greater-than text remains in the editor', async () => {
 const stored = '> Code selection';
 const other = '@Unrelated';
 const text = `> Original inline quote\n> Full detail\n\nDraft before ${stored} ${other} draft after.`;
 const from = text.indexOf(stored);
 const otherFrom = text.indexOf(other);
 const {mounted,run} = mount(text, [{
  kind:'plugin', pluginId:'codes', provider:'composer-quote-v1', id:'fixture', icon:'Quote',
  from, to:from+stored.length, label:stored,
 }, {
  kind:'plugin', pluginId:'another-plugin', provider:'unrelated', id:'other',
  from:otherFrom, to:otherFrom+other.length, label:other,
 }]);
 try {
  const cards = await screen.findByRole('list',{name:'Quotes'});
  expect(within(cards).getAllByRole('listitem')).toHaveLength(1);
  const editor = mounted.container.querySelector<HTMLElement>('.ProseMirror')!;
  expect(cards.compareDocumentPosition(editor) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(editor.textContent).toContain('> Original inline quote');
  expect(editor.querySelector('blockquote')).toBeNull();
  expect(within(cards).getByRole('button',{name:`Open quote: ${stored}`})).toBeTruthy();
  expect(mounted.inspection.composer.draft.mentions).toMatchObject([{id:'fixture'}, {id:'other'}]);
  expect(mounted.inspection.composer.text).toBe(text);
  fireEvent.click(within(cards).getByRole('button',{name:`Remove quote: ${stored}`}));
  await waitFor(()=>expect(mounted.inspection.composer.text).toBe(`> Original inline quote\n> Full detail\n\nDraft before  ${other} draft after.`));
  expect(screen.queryByRole('list',{name:'Quotes'})).toBeNull();
  expect(mounted.inspection.composer.draft.mentions).toMatchObject([{id:'other'}]);
  expect(run).not.toHaveBeenCalled();
 } finally { mounted.unmount(); }
});

// 카드만 있던 줄을 제거한 뒤 답장 입력으로 돌아간다.
it('cleans visual quote separators when the last saved card is removed', async () => {
 const top = 'Quote one';
 const bottom = 'Quote two';
 const text = `${top}\n\n${bottom}\n\nThe reply stays.`;
 const calls: string[] = [];
 // 저장됐던 Chat UI 카드의 원문을 제공하는 RPC를 재현한다.
 const callRpc: PluginBrowserBbSdk['plugins']['callRpc'] = async ({pluginId,method,outputSchema}) => {
  calls.push(`${pluginId}/${method}`);
  return outputSchema.parse({text:'<img src=x onerror=alert(1)>\n북마크된 원문'});
 };
 const {mounted} = mount(text, [top,bottom].map((label,index) => {
  const from = text.indexOf(label);
  return {kind:'plugin', pluginId:'bb-chat-ui', provider:'quote', id:`fixture-${index}`, from, to:from+label.length, label};
 }), callRpc);
 try {
  const cards = await screen.findByRole('list',{name:'Quotes'});
  expect(calls).toEqual([]);
  fireEvent.click(within(cards).getByRole('button',{name:'Open quote: Quote one'}));
  const detail = screen.getByRole('region',{name:'Quote preview: Quote one'});
  await within(detail).findByText(/북마크된 원문/);
  expect(detail.querySelector('img')).toBeNull();
  expect(calls).toEqual(['bb-chat-ui/readQuote']);
  fireEvent.click(within(cards).getByRole('button',{name:'Remove quote: Quote one'}));
  fireEvent.click(within(cards).getByRole('button',{name:'Remove quote: Quote two'}));
  await waitFor(()=>expect(mounted.inspection.composer.text).toBe('The reply stays.'));
  expect(screen.queryByRole('list',{name:'Quotes'})).toBeNull();
 } finally { mounted.unmount(); }
});

// 폰의 인용 원문을 컴포저와 분리된 드로어에 열고 닫는다.
it('opens a phone quote in a drawer outside the composer', async () => {
 vi.stubGlobal('matchMedia',(media:string)=>({media,matches:['(hover: none)','(pointer: coarse)','(any-pointer: coarse)'].includes(media),onchange:null,addEventListener(){},removeEventListener(){},addListener(){},removeListener(){},dispatchEvent(){return true;}}));
 const label = 'Code sample';
 // 폰에 표시할 실제 줄바꿈과 코드 원문을 제공한다.
 const callRpc: PluginBrowserBbSdk['plugins']['callRpc'] = async ({outputSchema}) => outputSchema.parse({text:'코멘트\nexample.ts:1\nconst test = true;'});
 const {mounted} = mount(label, [{kind:'plugin',pluginId:'codes',provider:'composer-quote-v1',id:'fixture',label,from:0,to:label.length}], callRpc);
 try {
  const button = await screen.findByRole('button',{name:`Open quote: ${label}`});
  fireEvent.click(button);
  const drawer = await screen.findByRole('dialog',{name:`Quote preview: ${label}`});
  expect(mounted.container.contains(drawer)).toBe(false);
  const body = await within(drawer).findByText(/const test = true;/);
  expect(body.textContent).toBe('코멘트\nexample.ts:1\nconst test = true;');
  fireEvent.click(within(drawer).getByRole('button',{name:'Close quote'}));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(button.getAttribute('aria-expanded')).toBe('false');
 } finally { mounted.unmount(); }
});

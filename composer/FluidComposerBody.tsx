import { attachComposerInputTrace, traceComposerInput, traceComposerAnimation } from '../lib/composer-input-trace';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { bindFluidComposerHeight, FLUID_COMPOSER_INPUT_MS, FLUID_COMPOSER_INPUT_EASING, FLUID_COMPOSER_INPUT_OVERSHOOT_BOUND, FLUID_COMPOSER_LINE_MS, FLUID_COMPOSER_MORPH_MS, FLUID_EDITOR_FOLLOW_ANIMATION, readFluidEditorPosition } from '../lib/fluid-composer-height';
import { needsFullWidthComposer } from '../lib/fluid-composer-layout';
import { EASE } from '../lib/motion';
import { bindFluidPillRow, FLUID_COMPOSER, fluidOptionCloseDuration } from '../lib/fluid-options-motion';
import { bindComposerScrollBoundary } from '../lib/composer-scroll-boundary';

// 인용 표식과 구분되는 공백 없는 일반 텍스트를 확인한다.
function isBodyText(node: Node | null) {
  return node?.nodeType === Node.TEXT_NODE && !!node.textContent?.trim();
}

// 실제 본문 두 줄이 이미 있는 편집기의 폭을 구조로 확인한다.
function hasStableMultilineBody(input: HTMLElement) {
  const last = input.lastElementChild;
  const previous = last?.previousElementSibling ?? null;
  if (last?.tagName === 'P' && previous?.tagName === 'P' &&
    isBodyText(last.firstChild) && isBodyText(previous.firstChild)) return true;
  const lineBreak = input.querySelector(':scope > p > br:not(.ProseMirror-trailingBreak, [data-promptbox-quote-source])');
  return lineBreak !== null && isBodyText(lineBreak.previousSibling) && isBodyText(lineBreak.nextSibling);
}

// 입력 높이와 모서리를 유지하고 옵션 필을 입력창 위에 독립적으로 표시한다.
export function FluidComposerBody({ editor, options, actions, attachments, voice, voiceMode = false, decoration, auxiliary, panel, panelOpen = false, discardPanel = false, toggle, draftText, draftEditVersion = 0, editorReady = true, trailingQuoteStart, initialMultiline = false, phone = false }: {
  editor: ReactNode;
  options: ReactNode;
  actions: ReactNode;
  attachments: ReactNode;
  voice?: ReactNode;
  voiceMode?: boolean;
  decoration?: ReactNode;
  auxiliary?: ReactNode;
  panel?: ReactNode;
  panelOpen?: boolean;
  discardPanel?: boolean;
  toggle?: ReactNode;
  draftText?: string;
  draftEditVersion?: number;
  editorReady?: boolean;
  trailingQuoteStart?: number;
  initialMultiline?: boolean;
  phone?: boolean;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const syncHeight = useRef<() => void>(() => {});
  const measuredMultiline = useRef(initialMultiline);
  const row = useRef<HTMLDivElement>(null), editorColumn = useRef<HTMLDivElement>(null);
  const optionColumn = useRef<HTMLDivElement>(null), actionColumn = useRef<HTMLDivElement>(null);
  const [multiline, setMultiline] = useState(initialMultiline);
  const [panelPresent, setPanelPresent] = useState(panelOpen);
  const panelLayer = useRef<HTMLDivElement>(null);
  const showPanel = !discardPanel && (panelOpen || panelPresent);
  // 옵션이 표시되는 동안만 정보 행을 기준으로 목록 위치를 맞춘다.
  useLayoutEffect(() => {
    const layer=panelLayer.current;
    const composer=layer?.closest<HTMLElement>(FLUID_COMPOSER);
    if (layer && composer) return bindFluidPillRow(layer,composer);
  },[showPanel]);
  // 퇴장이 끝날 때까지 옵션 노드를 유지하고 재열림·동작 줄이기·해제 때 예약을 정리한다.
  useLayoutEffect(() => {
    if (discardPanel) { setPanelPresent(false); return; }
    if (panelOpen) { setPanelPresent(true); return; }
    if (!panelPresent) return;
    const win = panelLayer.current?.ownerDocument.defaultView;
    if (!win) return;
    const motion = win.matchMedia('(prefers-reduced-motion: reduce)');
    const duration = panelLayer.current ? fluidOptionCloseDuration(panelLayer.current) : 0;
    const timer = win.setTimeout(() => setPanelPresent(false), duration);
    // 동작 줄이기를 켜면 남아 있는 옵션도 즉시 제거한다.
    const reduce = () => { if (motion.matches) setPanelPresent(false); };
    reduce(); motion.addEventListener('change', reduce);
    return () => { win.clearTimeout(timer); motion.removeEventListener('change', reduce); };
  }, [panelOpen, panelPresent, discardPanel]);
  const multilineRef = useRef(initialMultiline), layoutFrame = useRef<number | null>(null);
  const checkingRestoredLayout = useRef(initialMultiline);
  const stableDraftEdit = useRef(false);
  const composing = useRef(false);
  // iPhone 한글은 composition 없이 삭제→삽입으로도 조합한다. 중간 초안은 접힘에 쓰지 않는다.
  const nativeDeletePending = useRef(false);
  const phoneRef = useRef(phone);
  phoneRef.current = phone;
  const previousDraft = useRef({ text: draftText, voiceMode, editVersion: draftEditVersion });
  const previousPosition = useRef<{ x: number; y: number } | null>(null);
  const inputPosition = useRef<{ x: number; y: number } | null>(null);
  const layoutAnimation = useRef<Animation | null>(null);
  const actionAnimation = useRef<Animation | null>(null);
  const actionPosition = useRef<{ x: number; y: number } | null>(null);
  const readActionPosition = (column: HTMLElement) => {
    const box = column.getBoundingClientRect();
    const frame = viewport.current!.getBoundingClientRect();
    return { x: box.x - frame.x, y: box.y - frame.y };
  };
  const previousVoiceMode = useRef(voiceMode);
  const layoutProbe = useRef((_beforeInput?: { x: number; y: number }, _appendedQuote?: boolean, _draftEdited?: boolean) => {});
  // 입력 전 위치를 사용해 원격의 첫 프레임 보정과 현재 높이 곡선을 함께 유지한다.
  layoutProbe.current = (beforeInput, appendedQuote, draftEdited) => {
    traceComposerInput(viewport.current, 'layoutProbe.enter', {composing:composing.current});
    if (voiceMode) return;
    if (viewport.current?.closest('[data-bb-chat-ui-slot-open]')) return;
    const input = editorColumn.current?.querySelector<HTMLElement>('[data-bb-chat-ui-voice-transcript], .ProseMirror');
    if (!input || !row.current || !optionColumn.current || !actionColumn.current || !editorColumn.current || !content.current) return;
    if (editorReady && checkingRestoredLayout.current) {
      checkingRestoredLayout.current = false;
      // 복원한 본문 문단을 DOM에서 확인하면 첫 너비를 브라우저에 다시 묻지 않는다.
      if (multilineRef.current && input.childElementCount > 1) return;
    }
    // 이미 넓게 표시된 입력에 실제 본문 두 줄이 남아 있으면 폭은 그대로다.
    if ((appendedQuote || (draftEdited && multilineRef.current)) && hasStableMultilineBody(input)) {
      if (draftEdited && !nativeDeletePending.current) stableDraftEdit.current = true;
      return;
    }
    if (!draftText && previousVoiceMode.current === voiceMode) actionPosition.current = readActionPosition(actionColumn.current);
    const next = voiceMode || needsFullWidthComposer(row.current, input, optionColumn.current, actionColumn.current);
    traceComposerInput(viewport.current, 'layoutProbe.result', {composing:composing.current, needsFullWidth:next});
    // 한글 IME 조합 중에는 임시 글자 폭으로 접힘 판정이 흔들릴 수 있다.
    if ((composing.current || (phoneRef.current && nativeDeletePending.current)) && multilineRef.current && !next) return;
    if (next === multilineRef.current) return;
    previousPosition.current = beforeInput ?? readFluidEditorPosition(editorColumn.current, content.current);
    layoutAnimation.current?.cancel();
    multilineRef.current = next; setMultiline(next);
  };
  const scheduleLayout = useCallback(() => {
    const win = viewport.current?.ownerDocument.defaultView;
    if (!win || layoutFrame.current !== null) return;
    traceComposerInput(viewport.current, 'raf.schedule');
    layoutFrame.current = win.requestAnimationFrame(() => { traceComposerInput(viewport.current, 'raf.run'); layoutFrame.current = null; nativeDeletePending.current = false; layoutProbe.current(); });
  }, []);
  useLayoutEffect(() => {
    if (!viewport.current || !content.current) return;
    const win = viewport.current.ownerDocument.defaultView!;
    const element = viewport.current;
    const stopTrace = attachComposerInputTrace(element);
    const stopHeight = bindFluidComposerHeight(element, content.current, () => editorColumn.current);
    syncHeight.current = stopHeight.sync;
    const stopScroll = bindComposerScrollBoundary(element.closest<HTMLElement>('[data-bb-chat-ui-fluid-composer]') ?? element);
    const interruptPosition = (event: Event) => {
      if (!(event.target instanceof win.Element) || !event.target.closest('[data-bb-chat-ui-fluid-editor]')) return;
      if (event.type === 'beforeinput') traceComposerInput(element, 'beforeinput', {composing:composing.current, inputType:(event as InputEvent).inputType});
      if (!multilineRef.current) {
        // 좁은 열에서 이미 줄바꿈된 좌표를 모션 시작점으로 삼지 않는다.
        inputPosition.current = editorColumn.current && content.current ? readFluidEditorPosition(editorColumn.current, content.current) : null;
      }
      if (phoneRef.current && event.type === 'beforeinput') {
        const type = (event as InputEvent).inputType;
        if (type === 'deleteContentBackward') {
          nativeDeletePending.current = true;
          scheduleLayout();
          return;
        }
        if (nativeDeletePending.current && (type === 'insertText' || type === 'insertReplacementText')) return;
      }
      // ㅎ→호→회의 각 조합 입력으로 펼침을 강제 완료하면 높이·글자가 중간에서 튄다.
      // phone의 같은 조합은 모션을 이어가고 다음 일반 입력과 Enter는 기존처럼 해제한다.
      if (phoneRef.current && composing.current && event.type === 'beforeinput') return;
      const followers = editorColumn.current?.getAnimations?.().filter(animation => animation.id === FLUID_EDITOR_FOLLOW_ANIMATION && animation.playState === 'running') ?? [];
      if (layoutAnimation.current?.playState !== 'running' && !followers.length) return;
      if (element.getAttribute('data-bb-chat-ui-fluid-view') !== 'input') return;
      layoutAnimation.current?.cancel();
      layoutAnimation.current = null;
      for (const animation of followers) animation.cancel();
      editorColumn.current?.removeAttribute('data-bb-chat-ui-fluid-moving');
      // 연속 입력 때는 커서를 즉시 풀고, 아직 작은 창에 새 줄이 잘리지 않게 한다.
      const height = content.current?.getBoundingClientRect().height;
      if (height !== undefined && Number.isFinite(height) && height > 0) {
        const transition = element.style.transition;
        element.style.transition = 'none';
        element.style.height = `${height}px`;
        void element.offsetHeight;
        element.style.transition = transition;
      }
    };
    const interruptEnter = (event: KeyboardEvent) => { if (event.key === 'Enter') interruptPosition(event); };
    element.addEventListener('beforeinput', interruptPosition, true);
    element.addEventListener('keydown', interruptEnter, true);
    const motion = win.matchMedia('(prefers-reduced-motion: reduce)');
    const reduce = () => { if (motion.matches) { layoutAnimation.current?.cancel(); actionAnimation.current?.cancel(); } };
    motion.addEventListener('change', reduce);
    return () => {
      syncHeight.current = () => {};
      stopTrace();
      stopHeight(); layoutAnimation.current?.cancel(); actionAnimation.current?.cancel();
      stopScroll();
      element.removeEventListener('beforeinput', interruptPosition, true);
      element.removeEventListener('keydown', interruptEnter, true);
      if (layoutFrame.current !== null) win.cancelAnimationFrame(layoutFrame.current);
      motion.removeEventListener('change', reduce);
    };
  }, [scheduleLayout]);
  useLayoutEffect(() => {
    const input = editorColumn.current?.querySelector<HTMLElement>('.ProseMirror');
    if (!input) return;
    const start = () => { composing.current = true; traceComposerInput(viewport.current,'compositionstart',{composing:true}); };
    const end = () => { composing.current = false; traceComposerInput(viewport.current,'compositionend',{composing:false}); scheduleLayout(); };
    input.addEventListener('compositionstart', start);
    input.addEventListener('compositionend', end);
    return () => {
      input.removeEventListener('compositionstart', start);
      input.removeEventListener('compositionend', end);
      composing.current = false;
    };
  }, [editorReady, scheduleLayout]);
  useLayoutEffect(() => {
    const win = viewport.current?.ownerDocument.defaultView;
    if (!win?.ResizeObserver || !row.current) return;
    const element = viewport.current!;
    const observer = new win.ResizeObserver(() => {traceComposerInput(element,'ResizeObserver.layout');scheduleLayout();});
    element.addEventListener('bb-chat-ui:fluid-effort-layout', scheduleLayout);
    for (const element of [row.current, optionColumn.current, actionColumn.current]) if (element) observer.observe(element);
    scheduleLayout();
    return () => {
      observer.disconnect();
      element.removeEventListener('bb-chat-ui:fluid-effort-layout', scheduleLayout);
    };
  }, [!!voice, voiceMode, scheduleLayout]);
  useLayoutEffect(() => {
    // 입력이 좁은 열에서 먼저 줄바꿈된 한 프레임을 그리지 않게 한다.
    if (layoutFrame.current !== null) {
      traceComposerInput(viewport.current,'raf.cancel');
      viewport.current?.ownerDocument.defaultView?.cancelAnimationFrame(layoutFrame.current);
      layoutFrame.current = null;
    }
    const previousText = previousDraft.current.text;
    const beforeInput = previousText !== draftText ? inputPosition.current : null;
    inputPosition.current = null;
    const appendedQuote = editorReady && multilineRef.current && previousText !== undefined &&
      trailingQuoteStart === previousText.length + 2 && draftText !== undefined &&
      draftText.startsWith(previousText) && draftText.slice(previousText.length, trailingQuoteStart) === '\n\n';
    stableDraftEdit.current = false;
    layoutProbe.current(beforeInput ?? undefined, appendedQuote, previousDraft.current.editVersion !== draftEditVersion);
  }, [draftText, draftEditVersion, editorReady, panelOpen, trailingQuoteStart, voiceMode]);
  // 호스트가 초안을 바꾸거나 줄이 접힐 수 있으면 DOM 반영 뒤에 다시 확인한다.
  useEffect(() => {
    if (!stableDraftEdit.current) scheduleLayout();
  }, [draftText, draftEditVersion, editorReady, voiceMode, scheduleLayout]);
  useLayoutEffect(() => {
    const column = actionColumn.current, previous = actionPosition.current;
    const changed = previousVoiceMode.current !== voiceMode;
    previousVoiceMode.current = voiceMode;
    if (!column) return;
    actionAnimation.current?.cancel();
    const next = readActionPosition(column); actionPosition.current = next;
    if (!changed || !previous || !column.animate || column.ownerDocument.defaultView!.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const dx = previous.x - next.x, dy = previous.y - next.y;
    if (dx || dy) actionAnimation.current = column.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0, 0)' }], { duration: FLUID_COMPOSER_MORPH_MS, easing: EASE.out });
  }, [voiceMode]);
  // 직접 지울 때는 접힘 전환을 유지하고 호스트가 초안을 비울 때만 즉시 초기화한다.
  useLayoutEffect(() => {
    const cleared = !previousDraft.current.voiceMode && previousDraft.current.text !== undefined && previousDraft.current.text !== '' && draftText === '';
    const edited = previousDraft.current.editVersion !== draftEditVersion;
    previousDraft.current = { text: draftText, voiceMode, editVersion: draftEditVersion };
    const element = viewport.current;
    if (!element) return;
    if (edited || draftText !== '' || voiceMode) { element.removeAttribute('data-bb-chat-ui-fluid-reset'); return; }
    if (!cleared) return;
    element.setAttribute('data-bb-chat-ui-fluid-reset', 'true');
    element.style.transition = 'none';
    previousPosition.current = null;
    layoutAnimation.current?.cancel(); layoutAnimation.current = null;
    for (const animation of editorColumn.current?.getAnimations?.() ?? []) if (animation.id === FLUID_EDITOR_FOLLOW_ANIMATION) animation.cancel();
    editorColumn.current?.removeAttribute('data-bb-chat-ui-fluid-moving');
    if (layoutFrame.current !== null) { element.ownerDocument.defaultView?.cancelAnimationFrame(layoutFrame.current); layoutFrame.current = null; }
    multilineRef.current = false; setMultiline(false);
  }, [draftText, draftEditVersion, voiceMode]);
  // 같은 입력 노드의 가로 위치를 큰 펼침과 빠른 접힘에 맞춰 보정한다.
  useLayoutEffect(() => {
    // 첫 높이는 바인딩에서 읽고, 열 배치가 바뀔 때만 다시 읽는다.
    if (measuredMultiline.current !== multiline) {
      measuredMultiline.current = multiline;
      syncHeight.current();
    }
    const previous = previousPosition.current, column = editorColumn.current;
    previousPosition.current = null;
    if (!previous || !column?.animate || column.ownerDocument.defaultView!.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const next = content.current ? readFluidEditorPosition(column, content.current) : null;
    if (!next) return;
    const dx = previous.x - next.x;
    if (!dx) return;
    const horizontalEase = next.x - Math.max(0, dx) * FLUID_COMPOSER_INPUT_OVERSHOOT_BOUND < 0 ? EASE.out : FLUID_COMPOSER_INPUT_EASING;
    const animation = column.animate([{ transform: `translate(${dx}px, 0px)` }, { transform: 'translate(0, 0)' }], { duration: multiline ? FLUID_COMPOSER_INPUT_MS : FLUID_COMPOSER_LINE_MS, easing: multiline ? horizontalEase : 'ease-out' });
    if (viewport.current) traceComposerAnimation(viewport.current,animation);
    layoutAnimation.current = animation;
    // iOS draws its caret outside the page and does not follow this transform,
    // so phone CSS hides the caret until the column reaches its new place.
    column.setAttribute('data-bb-chat-ui-fluid-moving', '');
    animation.onfinish = animation.oncancel = () => {
      if (layoutAnimation.current === animation || layoutAnimation.current === null) column.removeAttribute('data-bb-chat-ui-fluid-moving');
    };
  }, [multiline]);
  return <>
    {showPanel ? <div ref={panelLayer} data-bb-chat-ui-fluid-panel-layer="" inert={!panelOpen || undefined} aria-hidden={!panelOpen || undefined}>{panel}</div> : null}
    <div ref={viewport} data-bb-chat-ui-fluid-height="" data-multiline={multiline} data-bb-chat-ui-fluid-view="input" data-voice-mode={voiceMode || undefined}>
    <div data-bb-chat-ui-fluid-surface="" aria-hidden="true"/>
    {decoration}
    <div ref={content} data-bb-chat-ui-fluid-content="">
      <div data-bb-chat-ui-fluid-auxiliary="" hidden={voiceMode}>{auxiliary}</div>
      <div data-bb-chat-ui-fluid-input="">
      <div data-bb-chat-ui-fluid-attachments="" hidden={voiceMode}>{attachments}</div>
      {voice ? <div data-bb-chat-ui-fluid-voice="">{voice}</div> : <div ref={row} data-bb-chat-ui-fluid-row="" data-multiline={multiline} data-voice-mode={voiceMode || undefined}>
        <div ref={optionColumn} data-bb-chat-ui-fluid-options="" hidden={voiceMode}>{options}</div>
        <div ref={editorColumn} data-bb-chat-ui-fluid-editor="" hidden={voiceMode}>{editor}</div>
        <div ref={actionColumn} data-bb-chat-ui-fluid-actions="">{actions}</div>
      </div>}
      </div>
    </div>
    {toggle ? <div data-bb-chat-ui-fluid-toggle="" hidden={voiceMode}>{toggle}</div> : null}
    </div>
  </>;
}

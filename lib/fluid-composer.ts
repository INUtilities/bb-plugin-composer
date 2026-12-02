import { LIGHT_GLASS_FACE, DARK_GLASS_FACE } from './glass-surface.ts';
import { FLUID_COMPOSER_MORPH_MS, FLUID_COMPOSER_SLOT_MS, FLUID_COMPOSER_INPUT_MS } from './fluid-composer-height.ts';
import { EASE } from './motion.ts';
import { fluidPickerCss } from './fluid-picker.ts';

const actionPill = '[data-bb-chat-ui-fluid-panel-list] [role="menuitem"]';
const fluidShell = '[data-promptbox-shell]:has([data-bb-chat-ui-fluid-composer])';
const voiceForm = '[data-bb-chat-ui-fluid-composer][data-bb-chat-ui-fluid-voice-only="true"]';
const voiceCapture = '[data-bb-chat-ui-voice-actions][data-appearance="composer"][data-active="true"]:not([data-split="true"])';
const voiceWithStop = `${voiceForm}:has(${voiceCapture}[data-gesture="toggle"])`;
const phoneForm = '[data-bb-chat-ui-fluid-composer][data-bb-composer-device="phone"]';
const nativeFooter = ':is([data-follow-up-composer-footer], [data-new-thread-footer]):not([hidden])';
const phoneFooterOwner = `:is([data-follow-up-composer], [data-promptbox-shell][data-app-composer-role="primary"]):not([hidden]):has(> [data-composer-box] ${phoneForm}):has(> ${nativeFooter})`;
const threadComposerFooter = '[data-scroll-footer]:has([data-app-composer-role="primary"]:not([hidden]) [data-follow-up-composer]:not([hidden]) [data-bb-chat-ui-fluid-composer])';
const phoneFooterFace = `${phoneFooterOwner} > ${nativeFooter}::before`;
const modelTrigger = 'button[aria-label^="Provider, model and reasoning"]';
const phoneExpandedRow = `${phoneForm}:not([data-bb-chat-ui-slot-enabled]) [data-bb-chat-ui-fluid-row][data-multiline="true"]:not([data-voice-mode="true"])`;
const phoneSingleRow = `${phoneForm} [data-bb-chat-ui-fluid-row][data-multiline="false"]`;

export const fluidComposerCss = `
${fluidPickerCss}
html[data-bb-chat-ui-fluid-mode] [data-bb-chat-ui-info-bar]:not([hidden]) { display:flex !important; }
/* 음성 상자는 같은 작성창의 위·아래 컨트롤을 임시로 숨긴다. */
[data-promptbox-shell]:has(form[data-bb-chat-ui-fluid-composer][data-promptbox-voice-active])
  :is([data-bb-chat-ui-info-bar], [data-follow-up-composer-footer], [data-new-thread-footer]) { display:none !important; }
/* BB가 렌더링한 하단의 기본 높이와 클릭을 좁은 패널에서도 유지한다. */
@container follow-up-composer style(--follow-up-composer-container-compact:true) {
  [data-follow-up-composer]:has([data-bb-chat-ui-fluid-composer]):not([data-follow-up-composer-footer-visible]) [data-follow-up-composer-footer]:not([hidden]) {
    opacity:1; pointer-events:auto; min-height:1.5rem; max-height:1.5rem; margin-top:0.25rem;
  }
}
@container promptbox-shell (width <= 22rem) {
  ${fluidShell} :is([data-follow-up-composer-footer],[data-new-thread-footer]) :is([data-promptbox-hide-branch-compact],[data-promptbox-hide-tiny]):not([hidden]) {
    display:inline-flex !important;
  }
}
/* 이 입력창이 보일 때 호스트 단색판과 기본 페이드는 같은 배경을 덮지 않는다. */
${threadComposerFooter} > .relative:has(> [data-overflow-fade="above"]) { background:transparent !important; }
${threadComposerFooter} > .relative > [data-overflow-fade="above"] { visibility:hidden; }
/* 하단 컨트롤 높이에 같은 여유를 더해 긴 입력에서도 뒤의 메시지가 비치게 한다. */
${threadComposerFooter}:has([data-follow-up-composer]:not([hidden]) > [data-follow-up-composer-footer]:not([hidden])):not(:has(${phoneForm}, form[data-bb-chat-ui-fluid-composer][data-promptbox-voice-active])) {
  --composer-footer-controls-height:2.75rem;
}
${threadComposerFooter}::before, ${threadComposerFooter}::after {
  content:""; position:absolute; pointer-events:none;
  inset:auto 0 0; block-size:calc(var(--composer-footer-controls-height,1rem) + 3rem);
}
${threadComposerFooter}::before {
  z-index:-2;
  --composer-footer-blur-mask:linear-gradient(to bottom,transparent,black 90%);
  -webkit-backdrop-filter:blur(8px); backdrop-filter:blur(8px);
  -webkit-mask-image:var(--composer-footer-blur-mask);
  mask-image:var(--composer-footer-blur-mask);
}
${threadComposerFooter}::after {
  z-index:-1;
  --composer-backdrop-base:var(--bb-chat-ui-glass-base,var(--background));
  background-image:linear-gradient(to bottom,
    transparent,
    color-mix(in oklab,var(--composer-backdrop-base) 12%,transparent) 45%,
    color-mix(in oklab,var(--composer-backdrop-base) 35%,transparent) 75%,
    color-mix(in oklab,var(--composer-backdrop-base) 65%,transparent) 90%,
    var(--composer-backdrop-base)
  );
}
/* 휴대폰에서는 BB 컨트롤을 입력 표면 뒤에 겹치는 상단 카드에 둔다. */
${phoneFooterOwner} {
  display:flex; flex-direction:column; reading-flow:flex-visual;
}
/* 기존 떠 있는 피드백 버튼이 표시되면 하단 액션의 화면 위치를 유지한다. */
html[data-bb-chat-ui-root-device="phone"]:has([data-agentation-root]:not([hidden])) ${phoneFooterOwner} {
  padding-block-end:2.75rem;
}
${phoneFooterOwner} > ${nativeFooter} {
  order:0; position:relative; z-index:0;
  margin:0 8px -13px; padding:0 6px 13px; gap:4px;
  min-height:58px; max-height:none;
  border:1px solid transparent; border-bottom:0;
  border-radius:18px 18px 0 0; background:none;
}
/* 카드 표면만 아래로 5px 밀어 BB 버튼의 44px 터치 영역을 유지한다. */
${phoneFooterFace} {
  content:""; position:absolute; z-index:-1; pointer-events:none; inset:4px 0 0;
  border:1px solid color-mix(in oklab,var(--foreground) 12%,transparent);
  border-bottom:0; border-radius:inherit;
}
${phoneFooterOwner} > [data-composer-box] {
  order:1; position:relative; z-index:1; min-width:0;
}
[data-bb-chat-ui-fluid-options-open]:not([data-bb-chat-ui-fluid-options-returning]) :is([data-bb-chat-ui-info-bar], [data-bb-chat-ui-slot-toolbar]) { pointer-events:none; }
[data-bb-chat-ui-fluid-options-open] :is([data-bb-chat-ui-info-bar], [data-bb-chat-ui-slot-toolbar]) > :not([data-bb-chat-ui-slot-toolbar]) { opacity:0; }
[data-bb-chat-ui-fluid-composer] {
  --bb-chat-ui-fluid-input-radius:24px;
  --bb-chat-ui-fluid-control-size:32px;
  --bb-chat-ui-fluid-voice-stop-size:calc(var(--bb-chat-ui-fluid-control-size) + 16px);
  --bb-chat-ui-fluid-voice-gap:8px;
  --bb-chat-ui-fluid-voice-reserve:0px;
  --bb-chat-ui-fluid-device-max:40dvh;
  --bb-chat-ui-fluid-max-height:max(96px,min(var(--bb-chat-ui-fluid-device-max),var(--bb-chat-ui-fluid-host-max,100dvh)));
  position:relative; width:100%; min-width:0; margin:0; padding:0; box-sizing:border-box;
  border:0; border-radius:var(--bb-chat-ui-fluid-input-radius); color:var(--foreground);
  background:transparent;
}
/* 슬롯 설정은 선택한 세 칸과 확인 버튼만 남기고 가운데에서 한 줄로 줄인다. */
/* 이동 없는 transform으로 fixed 슬롯의 기준을 같은 form에 유지한다. */
[data-bb-chat-ui-slot-enabled] { margin-inline:auto; transform:translateY(0); transition:width ${FLUID_COMPOSER_INPUT_MS}ms ${EASE.out}; }
[data-bb-chat-ui-slot-open] { width:min(100%,calc(var(--bb-chat-ui-slot-compact-width,100%) + var(--bb-slot-fast-peek-width,0px))); }
[data-bb-chat-ui-slot-open] :is([data-bb-chat-ui-fluid-auxiliary],[data-bb-chat-ui-fluid-attachments],[data-bb-chat-ui-fluid-editor],[data-bb-chat-ui-fluid-options],[data-bb-chat-ui-fluid-extra-actions]) { display:none !important; }
[data-bb-chat-ui-slot-open] [data-bb-chat-ui-fluid-row][data-multiline] { grid-template-columns:minmax(0,1fr) auto; grid-template-rows:auto; grid-template-areas:". actions"; row-gap:0; }
[data-bb-chat-ui-slot-open] [data-bb-chat-ui-fluid-actions] { justify-self:end; }
[data-bb-chat-ui-slot-open] [data-bb-chat-ui-fluid-height][data-multiline="true"] { border-radius:var(--bb-chat-ui-fluid-input-radius); }
${phoneFooterFace}, [data-bb-chat-ui-fluid-surface], [data-bb-chat-ui-fluid-toggle-face] {
  background:${LIGHT_GLASS_FACE}; backdrop-filter:blur(14px) saturate(1.25); -webkit-backdrop-filter:blur(14px) saturate(1.25);
}
[data-bb-chat-ui-fluid-surface], [data-bb-chat-ui-fluid-toggle-face] {
  position:absolute; inset:0; pointer-events:none; border-radius:inherit;
  box-shadow:0 8px 24px -12px color-mix(in oklab,var(--foreground) 22%,transparent),inset 0 1px 3px color-mix(in oklab,var(--popover) 35%,transparent);
}
[data-bb-chat-ui-fluid-composer] [hidden] { display:none !important; }
[data-bb-chat-ui-fluid-extra-actions] { display:contents; }
[data-bb-chat-ui-fluid-native-controls] { display:flex; flex-wrap:wrap; align-items:center; gap:8px; min-width:0; }
[data-bb-chat-ui-fluid-surface] {
  inset-inline-end:var(--bb-chat-ui-fluid-voice-reserve);
  transform:translateX(0); opacity:1;
  transition:transform ${FLUID_COMPOSER_MORPH_MS}ms ${EASE.out}, opacity ${FLUID_COMPOSER_MORPH_MS}ms ${EASE.out}, inset-inline-end ${FLUID_COMPOSER_MORPH_MS}ms ${EASE.out};
}
[data-bb-chat-ui-fluid-height][data-voice-mode="true"] { overflow:visible; }
${phoneForm} { --bb-chat-ui-fluid-input-radius:26px; --bb-chat-ui-fluid-control-size:36px; --bb-chat-ui-fluid-device-max:35dvh; --bb-chat-ui-fluid-compact-model-width:32px; }
.dark ${phoneFooterFace}, .dark [data-bb-chat-ui-fluid-surface], .dark [data-bb-chat-ui-fluid-toggle-face] { background:${DARK_GLASS_FACE}; }
.dark [data-bb-chat-ui-fluid-surface], .dark [data-bb-chat-ui-fluid-toggle-face] { box-shadow:0 8px 24px -12px color-mix(in oklab,var(--background) 60%,transparent),inset 0 1px 3px color-mix(in oklab,var(--foreground) 8%,transparent); }
[data-bb-chat-ui-fluid-height] { position:relative; display:flex; flex-direction:column; justify-content:flex-end; overflow:clip; border-radius:var(--bb-chat-ui-fluid-input-radius); }
[data-bb-chat-ui-fluid-toggle] { position:absolute; left:8px; bottom:8px; z-index:1; display:flex; border-radius:999px; }
[data-bb-chat-ui-fluid-toggle-face] { inset:4px; opacity:0; transition:opacity ${FLUID_COMPOSER_MORPH_MS}ms ${EASE.out}; }
[data-bb-chat-ui-fluid-composer] [data-bb-chat-ui-fluid-toggle] > button { position:relative; background:transparent; }
[data-bb-chat-ui-fluid-toggle-glyph] { position:relative; display:block; flex:none; width:24px; height:24px; pointer-events:none; }
[data-bb-chat-ui-fluid-toggle-glyph]::before, [data-bb-chat-ui-fluid-toggle-glyph]::after { content:""; position:absolute; left:50%; top:50%; width:1.5px; height:12px; border-radius:999px; background:currentColor; transform:translate(-50%,-50%) rotate(0deg); transition:transform ${FLUID_COMPOSER_MORPH_MS}ms ${EASE.out}; }
[data-bb-chat-ui-fluid-toggle-glyph]::after { transform:translate(-50%,-50%) rotate(90deg); }
[aria-expanded="true"] > [data-bb-chat-ui-fluid-toggle-glyph]::before { transform:translate(-50%,-50%) rotate(45deg); }
[aria-expanded="true"] > [data-bb-chat-ui-fluid-toggle-glyph]::after { transform:translate(-50%,-50%) rotate(135deg); }
[data-bb-chat-ui-fluid-content] { position:relative; min-width:0; flex:none; width:100%; display:flex; flex-direction:column; max-height:var(--bb-chat-ui-fluid-max-height); }
[data-bb-chat-ui-fluid-input] { position:relative; display:flex; flex-direction:column; min-width:0; min-height:0; }
[data-bb-chat-ui-fluid-panel-layer] { position:absolute; bottom:100%; left:0; z-index:20; width:100%; min-width:0; }
[data-bb-chat-ui-fluid-panel-layer][data-bb-chat-ui-pill-row-positioned] { top:var(--bb-chat-ui-pill-row-center); bottom:auto; transform:translateY(-50%); }
[data-bb-chat-ui-fluid-native-controls][hidden] { display:none !important; }
[data-bb-chat-ui-fluid-panel] { display:flex; flex-direction:column; width:100%; min-width:0; }
[data-bb-chat-ui-fluid-panel-list] { display:flex; flex-wrap:nowrap; gap:8px; min-width:0; min-height:0; overflow-x:auto; overflow-y:hidden; overscroll-behavior:contain; scrollbar-width:none; padding:8px; }
[data-bb-chat-ui-fluid-panel-list]::-webkit-scrollbar { display:none; }
${actionPill} { --bb-chat-ui-fluid-pill-height:32px; position:relative; display:inline-flex; flex:none; align-items:center; justify-content:flex-start; gap:8px; width:auto; min-width:0; max-width:none; min-height:var(--bb-chat-ui-fluid-pill-height); height:auto; padding:6px 12px; border-radius:999px; text-align:left; white-space:nowrap; font-size:12px; line-height:16px; background:${LIGHT_GLASS_FACE}; backdrop-filter:blur(14px) saturate(1.25); -webkit-backdrop-filter:blur(14px) saturate(1.25); box-shadow:inset 0 1px 3px color-mix(in oklab,var(--popover) 35%,transparent); }
.dark ${actionPill} { background:${DARK_GLASS_FACE}; box-shadow:inset 0 1px 3px color-mix(in oklab,var(--foreground) 8%,transparent); }
${actionPill}:is(:hover,:focus-visible):not(:disabled):not([data-disabled]) { background-color:color-mix(in oklab,var(--foreground) 8%,transparent); }
${actionPill} > :is([data-icon-root], svg) { flex:none; width:16px; height:16px; }
${actionPill} > span { min-width:0; }
[data-bb-chat-ui-fluid-panel-list] > p { margin:8px; color:var(--muted-foreground); font-size:12px; line-height:18px; }
[data-bb-chat-ui-fluid-composer][data-bb-composer-device="phone"] ${actionPill} { --bb-chat-ui-fluid-pill-height:36px; padding:8px 12px; font-size:13px; }
[data-bb-chat-ui-fluid-composer][data-bb-composer-device="phone"] [data-bb-chat-ui-fluid-editor][data-bb-chat-ui-fluid-moving] .ProseMirror { caret-color:transparent; }
[data-bb-chat-ui-fluid-row] { display:grid; flex:1 1 auto; grid-template-columns:auto minmax(0,1fr) auto; grid-template-rows:minmax(0,1fr); grid-template-areas:"options editor actions"; align-items:end; gap:4px; padding:8px; min-height:48px; box-sizing:border-box; }
[data-bb-chat-ui-fluid-row][data-multiline="true"] { grid-template-areas:"editor editor editor" "options . actions"; grid-template-rows:minmax(0,1fr) auto; row-gap:8px; }
[data-bb-chat-ui-fluid-row][data-voice-mode="true"] { grid-template-columns:minmax(0,1fr) auto minmax(0,1fr); grid-template-areas:". actions ."; grid-template-rows:auto; align-items:center; row-gap:0; padding:0; }
[data-bb-chat-ui-fluid-row][data-voice-mode="true"] > [data-bb-chat-ui-fluid-options] { display:none; }
[data-bb-chat-ui-fluid-row][data-voice-mode="true"] > [data-bb-chat-ui-fluid-actions] { justify-self:center; }
[data-bb-chat-ui-fluid-options], [data-bb-chat-ui-fluid-actions] { display:flex; align-items:center; min-width:0; gap:4px; }
[data-bb-chat-ui-fluid-options] { grid-area:options; padding-left:calc(var(--bb-chat-ui-fluid-control-size) + 4px); height:var(--bb-chat-ui-fluid-control-size); }
/* 기본 한 줄은 입력 뒤에 모델·Effort를 두고 + 예약 폭은 같은 행의 왼쪽에 유지한다. */
[data-bb-chat-ui-fluid-composer]:not([data-bb-chat-ui-slot-enabled]) [data-bb-chat-ui-fluid-row][data-multiline="false"]:not([data-voice-mode="true"]) { grid-template-columns:minmax(0,1fr) auto auto; grid-template-areas:"editor options actions"; padding-left:calc(var(--bb-chat-ui-fluid-control-size) + 12px); }
[data-bb-chat-ui-fluid-composer]:not([data-bb-chat-ui-slot-enabled]) [data-bb-chat-ui-fluid-row][data-multiline="false"]:not([data-voice-mode="true"]) > [data-bb-chat-ui-fluid-options] { padding-left:0; }
[data-bb-chat-ui-fluid-model-controls] { display:flex; align-items:center; gap:2px; min-width:0; }
[data-bb-chat-ui-fluid-model-controls] [data-bb-chat-ui-fluid-native-controls] { flex-wrap:nowrap; gap:2px; }
[data-bb-chat-ui-fluid-model-controls] [data-bb-chat-ui-fluid-native-controls] button[aria-label^="Provider, model and reasoning"] > svg[data-icon="ChevronDown"] { display:none; }
/* 닫힘·열림과 phone의 잔여 hover 모두 입력 안의 모델 버튼에 배경을 만들지 않는다. */
[data-bb-chat-ui-fluid-composer] [data-bb-chat-ui-fluid-model-controls] button[aria-label^="Provider, model and reasoning"],
[data-bb-chat-ui-fluid-composer] [data-bb-chat-ui-fluid-model-controls] button[aria-label^="Provider, model and reasoning"]:is(:hover,:active,[data-state="open"]) { background:transparent; }
[data-bb-chat-ui-fluid-model-controls][data-bb-chat-ui-fluid-separate-effort] [data-bb-chat-ui-fluid-native-controls] button[aria-label^="Provider, model and reasoning"] > span > span[data-promptbox-hide-compact],
[data-bb-chat-ui-fluid-model-controls][data-bb-chat-ui-fluid-separate-effort] [data-bb-chat-ui-fluid-native-controls] button[aria-label^="Provider, model and reasoning"] [data-model-loading-placeholder="trigger-reasoning"] { display:none; }
[data-bb-chat-ui-fluid-effort] { gap:6px; height:32px; padding:0 8px; border-radius:999px; font-size:12px; line-height:16px; font-weight:400; white-space:nowrap; color:var(--muted-foreground); background:transparent; }
[data-bb-chat-ui-fluid-effort]:hover { background:transparent; color:var(--muted-foreground); }
[data-bb-chat-ui-fluid-effort] > svg { flex:none; width:20px; height:16px; }
[data-bb-chat-ui-fluid-effort-label] { display:inline-flex; flex:none; align-items:center; justify-content:center; max-width:70px; overflow:clip; }
[data-bb-chat-ui-fluid-effort] { transition:gap 300ms cubic-bezier(.175,.885,.32,1.275); }
[data-bb-chat-ui-fluid-effort-label] { transition:max-width 300ms cubic-bezier(.175,.885,.32,1.275),opacity 300ms ease; }
[data-bb-chat-ui-fluid-row][data-multiline="false"] [data-bb-chat-ui-fluid-effort]:not([data-bb-chat-ui-fluid-effort-peek]) { gap:0; }
[data-bb-chat-ui-fluid-row][data-multiline="false"] [data-bb-chat-ui-fluid-effort]:not([data-bb-chat-ui-fluid-effort-peek]) > [data-bb-chat-ui-fluid-effort-label] { max-width:0px; opacity:0; }
@media (prefers-reduced-motion:reduce) { [data-bb-chat-ui-fluid-effort], [data-bb-chat-ui-fluid-effort-label] { transition:none; } }
[data-bb-chat-ui-fluid-effort-value] { display:block; flex:none; width:max-content; max-width:70px; overflow:hidden; text-overflow:ellipsis; transform-origin:center; color:color-mix(in oklab,var(--muted-foreground) 72%,transparent); }
[data-bb-chat-ui-fluid-actions] { grid-area:actions; }
[data-bb-chat-ui-fluid-actions] > [data-promptbox-submit-group] { display:flex; align-items:center; flex:none; }
[data-bb-chat-ui-fluid-composer] [data-promptbox-send-menu] { margin-left:0; border-radius:999px; overflow:hidden; }
[data-bb-chat-ui-fluid-editor] { grid-area:editor; align-self:center; min-width:0; }
[data-bb-chat-ui-fluid-row]:is([data-multiline="true"], [data-voice-mode="true"]) > [data-bb-chat-ui-fluid-editor] { align-self:stretch; min-height:0; display:flex; flex-direction:column; padding:8px 8px 0; }
[data-bb-chat-ui-fluid-editor] > [data-bb-chat-ui-voice-editor], [data-bb-chat-ui-fluid-editor] > [data-bb-chat-ui-voice-editor] > div { display:flex; flex-direction:column; min-height:0; }
[data-bb-chat-ui-voice-editor] > [hidden] { display:none !important; }
[data-bb-chat-ui-fluid-composer] [data-promptbox-editor-scroll] { flex:1 1 auto; max-height:calc(var(--bb-chat-ui-fluid-max-height) - var(--bb-chat-ui-fluid-control-size) - 32px); padding:0 4px; font-size:14px; line-height:24px; overflow-y:auto; overscroll-behavior:contain; scrollbar-width:thin; }
[data-bb-chat-ui-fluid-composer] [data-promptbox-editor-content] { height:auto; min-height:24px; }
[data-bb-chat-ui-fluid-composer] .ProseMirror[contenteditable] { min-height:24px; line-height:24px; font-size:inherit; white-space:pre-wrap; overflow-wrap:anywhere; outline:none; }
[data-bb-chat-ui-fluid-composer] .ProseMirror p { margin:0; }
[data-bb-chat-ui-fluid-composer] .ProseMirror p.is-editor-empty:first-child { position:relative; }
[data-bb-chat-ui-fluid-composer] .ProseMirror p.is-editor-empty:first-child::before { content:attr(data-placeholder); position:absolute; inset:0; float:none; height:24px; max-width:100%; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; pointer-events:none; }
[data-bb-chat-ui-fluid-composer] :is([data-promptbox-submit-action], button[aria-label="Prompt actions"], button[aria-label="Start voice input"], [data-bb-chat-ui-voice-record]) { width:32px; height:32px; min-width:32px; min-height:32px; padding:0; margin:0; border-radius:999px; }
[data-bb-chat-ui-fluid-options] button[aria-label^="Provider, model and reasoning"] { max-width:140px; min-width:32px; height:32px; margin:0; border-radius:999px; }
[data-bb-chat-ui-fluid-options] button[aria-label^="Provider, model and reasoning"] > span { min-width:0; overflow:hidden; text-overflow:ellipsis; }
[data-bb-chat-ui-fluid-composer] [data-promptbox-submit-label] { display:none; }
[data-bb-chat-ui-fluid-attachments]:empty { display:none; }
/* 첨부 묶음 안쪽에 여백을 두고 업로드 중에도 같은 모서리로 이미지를 자른다. */
[data-bb-chat-ui-fluid-attachments] [data-composer-attachment-list] { margin:0; padding:16px 16px 8px; }
[data-bb-chat-ui-fluid-attachments] [data-composer-attachment-media] { display:block; border-radius:18px; overflow:hidden; isolation:isolate; }
[data-bb-chat-ui-fluid-attachments] [data-composer-attachment-media] img { display:block; border-radius:inherit; }
[data-bb-chat-ui-fluid-attachments], [data-bb-chat-ui-fluid-auxiliary] { flex-shrink:1; min-height:0; max-height:calc((var(--bb-chat-ui-fluid-max-height) - var(--bb-chat-ui-fluid-control-size) - 56px) / 2); overflow-y:auto; overscroll-behavior:contain; }
[data-bb-chat-ui-fluid-auxiliary]:empty { display:none; }
[data-bb-chat-ui-fluid-voice] { padding:8px; min-height:48px; display:flex; align-items:center; }
[data-bb-chat-ui-fluid-composer][data-bb-composer-device="phone"] [data-bb-chat-ui-fluid-row] { min-height:52px; }
[data-bb-chat-ui-fluid-composer][data-bb-composer-device="phone"] [data-promptbox-editor-scroll] { font-size:16px; }
[data-bb-chat-ui-fluid-composer][data-bb-composer-device="phone"] :is([data-promptbox-submit-action], button[aria-label="Prompt actions"], button[aria-label="Start voice input"], [data-bb-chat-ui-voice-record]) { width:36px; height:36px; min-width:36px; min-height:36px; }
${phoneForm} [data-bb-chat-ui-fluid-options] ${modelTrigger} > :not(:first-child) { display:none; }
${phoneSingleRow} [data-bb-chat-ui-fluid-options] ${modelTrigger} { width:var(--bb-chat-ui-fluid-compact-model-width); max-width:var(--bb-chat-ui-fluid-compact-model-width); padding-inline:6px; gap:0; }
${phoneSingleRow} [data-bb-chat-ui-fluid-native-controls] ${modelTrigger} > span.contents > :not(:first-child) { display:none; }
${phoneExpandedRow} { grid-template-columns:minmax(0,1fr) auto; grid-template-areas:"editor editor" "options actions"; }
${phoneExpandedRow} > [data-bb-chat-ui-fluid-options] { justify-self:start; max-width:100%; }
${phoneExpandedRow} ${modelTrigger} { flex-shrink:1; }
${phoneExpandedRow} [data-bb-chat-ui-fluid-effort] { flex:none; }
[data-bb-chat-ui-voice-options] { display:flex; align-items:center; gap:4px; }
[data-bb-chat-ui-voice-options][inert] { opacity:.4; }
[data-bb-chat-ui-voice-actions] {
  --bb-chat-ui-voice-pill-width:calc(var(--bb-chat-ui-fluid-control-size) * 2.5);
  --bb-chat-ui-voice-pill-height:calc(var(--bb-chat-ui-fluid-control-size) + 16px);
  --bb-chat-ui-voice-orb-size:min(calc(var(--bb-chat-ui-fluid-control-size) * 2 + 48px),calc(var(--bb-chat-ui-fluid-max-height) - 16px));
  --bb-chat-ui-voice-shift:calc((var(--bb-chat-ui-voice-pill-width) + 16px) / 2);
  position:relative; display:inline-flex; align-items:center; height:var(--bb-chat-ui-fluid-control-size);
}
/* orb와 선택지는 같은 중심·고정 영역을 공유하고 pill 높이는 기존 한 줄 높이를 유지한다. */
[data-bb-chat-ui-voice-actions][data-active="true"] { width:calc(var(--bb-chat-ui-voice-pill-width) * 2 + 16px); height:calc(var(--bb-chat-ui-voice-orb-size) + 16px); }
[data-bb-chat-ui-voice-primary] { touch-action:manipulation; user-select:none; -webkit-user-select:none; -webkit-touch-callout:none; }
html [data-bb-chat-ui-fluid-composer] :is([data-bb-chat-ui-voice-primary], [data-bb-chat-ui-voice-send]) { position:relative; flex:none; width:var(--bb-chat-ui-fluid-control-size); height:var(--bb-chat-ui-fluid-control-size); min-width:var(--bb-chat-ui-fluid-control-size); min-height:var(--bb-chat-ui-fluid-control-size); padding:0; margin:0; border-radius:999px; }
html [data-bb-chat-ui-fluid-composer] [data-bb-chat-ui-voice-actions][data-active="true"] > button {
  position:absolute; left:50%; top:50%; width:var(--bb-chat-ui-voice-pill-width); height:var(--bb-chat-ui-voice-pill-height); min-width:0; min-height:0; padding-inline:8px;
  border:0; background:transparent; color:var(--foreground);
  transform:translate(-50%,-50%); transition:width 520ms ${EASE.droplet}, height 520ms ${EASE.droplet}, transform 520ms ${EASE.droplet}, opacity 300ms ${EASE.out};
}
html [data-bb-chat-ui-fluid-composer] [data-bb-chat-ui-voice-actions][data-active="true"]:not([data-split="true"]) > [data-bb-chat-ui-voice-primary] { width:var(--bb-chat-ui-voice-orb-size); height:var(--bb-chat-ui-voice-orb-size); padding:0; }
[data-bb-chat-ui-voice-waveform] { position:absolute; left:50%; top:50%; z-index:1; display:block; width:min(72px,var(--bb-chat-ui-voice-orb-size)); height:min(72px,var(--bb-chat-ui-voice-orb-size)); transform:translate(-50%,-50%); overflow:visible; flex:none; opacity:1; pointer-events:none; transition:opacity 220ms ${EASE.out}; }
[data-bb-chat-ui-fluid-composer][data-bb-composer-device="phone"] [data-bb-chat-ui-voice-waveform] { width:min(80px,var(--bb-chat-ui-voice-orb-size)); height:min(80px,var(--bb-chat-ui-voice-orb-size)); }
[data-bb-chat-ui-voice-orbit] > svg { position:absolute; inset:0; width:100%; height:100%; overflow:visible; }
[data-bb-chat-ui-voice-actions][data-split="true"] [data-bb-chat-ui-voice-waveform] { opacity:0; }
[data-bb-chat-ui-voice-actions][data-leaving="true"] > [data-bb-chat-ui-voice-primary]:disabled { opacity:1; }
[data-bb-chat-ui-voice-actions][data-active="true"] > button::before { content:""; position:absolute; inset:0; border-radius:inherit; background:var(--foreground); opacity:0; pointer-events:none; }
[data-bb-chat-ui-voice-actions][data-split="true"] > button::before { opacity:1; animation:bb-chat-ui-voice-form 520ms ${EASE.droplet}; }
[data-bb-chat-ui-voice-send] [data-icon-root], [data-bb-chat-ui-voice-stop-symbol] { z-index:1; }
[data-bb-chat-ui-voice-send] [data-icon-root] { position:relative; }
[data-bb-chat-ui-voice-stop-symbol] { position:absolute; inset:0; display:flex; align-items:center; justify-content:center; opacity:0; transition:opacity ${FLUID_COMPOSER_MORPH_MS}ms ${EASE.out}; }
html [data-bb-chat-ui-fluid-composer] [data-bb-chat-ui-voice-send] { opacity:0; pointer-events:none; }
html [data-bb-chat-ui-fluid-composer] [data-bb-chat-ui-voice-actions][data-split="true"] > button { color:var(--background); }
html [data-bb-chat-ui-fluid-composer] [data-bb-chat-ui-voice-actions][data-split="true"] > [data-bb-chat-ui-voice-primary] { transform:translate(calc(-50% - var(--bb-chat-ui-voice-shift)),-50%); }
[data-bb-chat-ui-voice-actions][data-split="true"] [data-bb-chat-ui-voice-stop-symbol] { opacity:1; }
html [data-bb-chat-ui-fluid-composer] [data-bb-chat-ui-voice-actions][data-split="true"] > [data-bb-chat-ui-voice-send] { opacity:1; transform:translate(calc(-50% + var(--bb-chat-ui-voice-shift)),-50%); pointer-events:auto; }
html [data-bb-chat-ui-fluid-composer] [data-bb-chat-ui-voice-actions][data-split="true"] > button:disabled { opacity:.5; }
[data-bb-chat-ui-voice-neck] { position:absolute; left:50%; top:50%; width:var(--bb-chat-ui-fluid-control-size); height:var(--bb-chat-ui-voice-pill-height); color:var(--foreground); opacity:0; pointer-events:none; transform:translate(-50%,-50%) scale(.5,1); }
[data-bb-chat-ui-voice-actions][data-split="true"] > [data-bb-chat-ui-voice-neck] { animation:bb-chat-ui-voice-separate 520ms ${EASE.droplet}; }
@keyframes bb-chat-ui-voice-separate {
  0%,15% { opacity:0; transform:translate(-50%,-50%) scale(.5,1); }
  25% { opacity:1; transform:translate(-50%,-50%) scale(.7,1); }
  55% { opacity:1; transform:translate(-50%,-50%) scale(1,.65); }
  76% { opacity:1; transform:translate(-50%,-50%) scale(1.1,.18); }
  88%,100% { opacity:0; transform:translate(-50%,-50%) scale(1.1,0); }
}
@keyframes bb-chat-ui-voice-form {
  0% { opacity:0; transform:scale(.24,.9); }
  24% { opacity:1; transform:scale(.68,1.15); }
  58% { opacity:1; transform:scale(1.12,.88); }
  80% { opacity:1; transform:scale(.98,1.04); }
  100% { opacity:1; transform:scale(1); }
}
[data-bb-chat-ui-voice-transcript] { flex:none; white-space:pre-wrap; overflow-wrap:anywhere; line-height:24px; min-height:24px; }
[data-bb-chat-ui-voice-transcript] p { margin:0; }
[data-bb-chat-ui-voice-transcript][data-placeholder] { color:var(--muted-foreground); }
[data-bb-chat-ui-voice-error] { color:var(--muted-foreground); }
[data-bb-chat-ui-voice-choice] { min-width:32px; height:32px; margin:0; padding:0 8px; border-radius:999px; font-size:12px; line-height:16px; }
[data-bb-chat-ui-voice-cancel] { width:24px; height:32px; min-width:24px; padding:0; border-radius:999px; }
[data-bb-chat-ui-voice-editor] { position:relative; }
[data-bb-chat-ui-fluid-composer][data-bb-composer-device="phone"] [data-bb-chat-ui-voice-choice],
[data-bb-chat-ui-fluid-composer][data-bb-composer-device="phone"] [data-bb-chat-ui-voice-cancel] { height:36px; font-size:13px; }
@media (prefers-reduced-motion: reduce) { [data-bb-chat-ui-fluid-composer], [data-bb-chat-ui-fluid-surface], [data-bb-chat-ui-fluid-height], [data-bb-chat-ui-fluid-input], [data-bb-chat-ui-fluid-panel-layer], [data-bb-chat-ui-fluid-toggle-face], [data-bb-chat-ui-fluid-toggle-glyph]::before, [data-bb-chat-ui-fluid-toggle-glyph]::after, [data-bb-chat-ui-voice-primary], [data-bb-chat-ui-voice-send], [data-bb-chat-ui-voice-stop-symbol] { transition:none !important; } }
/* 같은 음량 분석으로 바닥의 빛과 파형을 그린다. */
[data-bb-chat-ui-voice-glow] { position:absolute; inset:0; z-index:0; overflow:hidden; border-radius:inherit; pointer-events:none; }
[data-bb-chat-ui-voice-glow] > i { position:absolute; left:5%; bottom:-6px; width:90%; height:20px; transform-origin:50% 100%; background:radial-gradient(ellipse at 50% 100%,color-mix(in oklab,var(--ring,var(--foreground)) 90%,transparent) 0%,color-mix(in oklab,var(--ring,var(--foreground)) 38%,transparent) 28%,transparent 74%); }
[data-bb-chat-ui-voice-actions][data-appearance="composer"][data-active="true"] { width:auto; height:var(--bb-chat-ui-fluid-control-size); gap:8px; }
html [data-bb-chat-ui-fluid-composer] [data-bb-chat-ui-voice-actions][data-appearance="composer"][data-active="true"] > :is([data-bb-chat-ui-voice-primary],[data-bb-chat-ui-voice-send]) { position:relative; left:auto; top:auto; width:var(--bb-chat-ui-fluid-control-size); height:var(--bb-chat-ui-fluid-control-size); min-width:var(--bb-chat-ui-fluid-control-size); min-height:var(--bb-chat-ui-fluid-control-size); padding:0; transform:none; background:transparent; color:var(--foreground); }
html [data-bb-chat-ui-fluid-composer] [data-bb-chat-ui-voice-actions][data-appearance="composer"] > [data-bb-chat-ui-voice-primary] {
  transition:width ${FLUID_COMPOSER_MORPH_MS}ms ${EASE.out}, height ${FLUID_COMPOSER_MORPH_MS}ms ${EASE.out}, background-color ${FLUID_COMPOSER_MORPH_MS}ms ${EASE.out};
}
[data-bb-chat-ui-voice-actions][data-appearance="composer"] > button::before { display:none; }
[data-bb-chat-ui-voice-actions][data-appearance="composer"][data-active="true"] [data-bb-chat-ui-voice-stop-symbol] { opacity:1; }
[data-bb-chat-ui-voice-actions][data-appearance="composer"]:not([data-split="true"]) > [data-bb-chat-ui-voice-send] { display:none; }
[data-bb-chat-ui-voice-actions][data-appearance="composer"] > [data-bb-chat-ui-voice-send][aria-busy="true"] { display:none; }
/* 탭 녹음은 파형 표면만 줄이고, 같은 마이크 버튼을 오른쪽 정지 버튼으로 전환한다. */
${voiceForm}:has(${voiceCapture}) [data-bb-chat-ui-fluid-row][data-voice-mode="true"] {
  grid-template-columns:minmax(0,1fr) auto; grid-template-areas:". actions"; padding-inline-end:8px;
}
${voiceWithStop} {
  --bb-chat-ui-fluid-voice-reserve:calc(var(--bb-chat-ui-fluid-voice-stop-size) + var(--bb-chat-ui-fluid-voice-gap));
}
${voiceWithStop} [data-bb-chat-ui-fluid-row][data-voice-mode="true"] { padding-inline-end:0; }
${voiceWithStop} ${voiceCapture} {
  height:var(--bb-chat-ui-fluid-voice-stop-size);
}
${voiceWithStop} ${voiceCapture} > [data-bb-chat-ui-voice-primary] {
  width:var(--bb-chat-ui-fluid-voice-stop-size); height:var(--bb-chat-ui-fluid-voice-stop-size);
  background:var(--destructive); color:var(--destructive-foreground,var(--background));
  box-shadow:inset 0 1px 2px color-mix(in oklab,var(--destructive-foreground,var(--background)) 25%,transparent),
    0 3px 12px color-mix(in oklab,var(--destructive) 28%,transparent);
  transition:width ${FLUID_COMPOSER_MORPH_MS}ms ${EASE.out}, height ${FLUID_COMPOSER_MORPH_MS}ms ${EASE.out};
}
${voiceForm} [data-bb-chat-ui-fluid-surface] {
  box-shadow:inset 0 1px 2px color-mix(in oklab,var(--foreground) 21%,transparent),
    inset 0 -1px 2px color-mix(in oklab,var(--foreground) 12%,transparent);
}
[data-bb-chat-ui-voice-visual] { position:absolute; inset:0; pointer-events:none; color:var(--foreground); }
html [data-bb-chat-ui-fluid-composer] [data-bb-chat-ui-voice-visual] > [data-bb-chat-ui-voice-orbit] { left:auto; top:auto; right:4px; bottom:4px; width:calc(var(--bb-chat-ui-fluid-control-size) + 8px); height:calc(var(--bb-chat-ui-fluid-control-size) + 8px); transform:none; }
[data-bb-chat-ui-voice-bars] { position:absolute; left:calc(var(--bb-chat-ui-fluid-control-size) + 20px); right:calc(var(--bb-chat-ui-fluid-control-size) + 20px); top:calc((var(--bb-chat-ui-fluid-control-size) - 8px) / 2); height:24px; opacity:.8; }
[data-bb-chat-ui-voice-bars] > svg { display:block; width:100%; height:100%; overflow:visible; }
[data-bb-chat-ui-voice-visual="bars"] {
  inset-inline-end:var(--bb-chat-ui-fluid-voice-reserve);
  border-radius:var(--bb-chat-ui-fluid-input-radius);
  transition:inset-inline-end ${FLUID_COMPOSER_MORPH_MS}ms ${EASE.out};
  animation:bb-chat-ui-composer-voice-in 220ms ${EASE.out} both;
}
[data-bb-chat-ui-voice-visual="bars"][data-exiting="true"] { animation-name:bb-chat-ui-composer-voice-out; }
@keyframes bb-chat-ui-composer-voice-in { from { opacity:0; } to { opacity:1; } }
@keyframes bb-chat-ui-composer-voice-out { from { opacity:1; } to { opacity:0; } }
[data-bb-chat-ui-voice-visual="bars"] [data-bb-chat-ui-voice-glow] { opacity:.28; }
[data-bb-chat-ui-voice-visual="bars"] [data-bb-chat-ui-voice-bars] {
  inset-inline:16px; top:50%; height:34px; max-width:320px; margin-inline:auto;
  transform:translateY(-50%); opacity:1;
  filter:drop-shadow(0 0 2px color-mix(in oklab,var(--foreground) 82%,transparent))
    drop-shadow(0 0 6px color-mix(in oklab,var(--ring,var(--foreground)) 64%,transparent));
}
${voiceForm}:has(${voiceCapture}[data-gesture="hold"]) [data-bb-chat-ui-voice-bars] {
  inset-inline-end:calc(var(--bb-chat-ui-fluid-control-size) + 16px);
}
[data-bb-chat-ui-voice-visual="bars"] [data-bb-chat-ui-voice-bars] > svg { stroke-width:2.2px; }
@media (prefers-reduced-motion: reduce) { [data-bb-chat-ui-voice-neck] { animation:none !important; opacity:0; } [data-bb-chat-ui-voice-actions] > button::before { animation:none !important; } :is([data-bb-chat-ui-voice-waveform], [data-bb-chat-ui-voice-visual]) { transition:none !important; } [data-bb-chat-ui-voice-visual="bars"] { animation:none; } }
/* 한 줄은 반원을 유지하고 여러 줄 입력의 실제 clip과 배경만 스쿼클로 바꾼다. */
@supports (corner-shape: squircle) {
  [data-bb-chat-ui-fluid-height] { corner-shape:round; }
  [data-bb-chat-ui-fluid-height][data-multiline="true"][data-bb-chat-ui-fluid-view="input"]:not([data-voice-mode="true"]) { border-radius:50.6px; corner-shape:squircle; }
  [data-bb-chat-ui-fluid-composer][data-bb-composer-device="phone"] [data-bb-chat-ui-fluid-height][data-multiline="true"][data-bb-chat-ui-fluid-view="input"]:not([data-voice-mode="true"]) { border-radius:54.9px; }
  [data-bb-chat-ui-slot-open] [data-bb-chat-ui-fluid-height][data-multiline="true"][data-bb-chat-ui-fluid-view="input"],
  [data-bb-chat-ui-fluid-composer][data-bb-composer-device="phone"][data-bb-chat-ui-slot-open] [data-bb-chat-ui-fluid-height][data-multiline="true"][data-bb-chat-ui-fluid-view="input"] { border-radius:var(--bb-chat-ui-fluid-input-radius); corner-shape:round; }
  [data-bb-chat-ui-fluid-height] > [data-bb-chat-ui-fluid-surface],
  [data-bb-chat-ui-fluid-height] > [data-bb-chat-ui-voice-glow] { corner-shape:inherit; }
}
/* 함께 로드된 Chat UI의 이전 전역 규칙보다 Composer 소유 전환을 우선한다. */
html [data-bb-plugin="composer"] [data-bb-chat-ui-fluid-composer] :is([data-bb-chat-ui-fluid-surface], [data-bb-chat-ui-fluid-toggle-face], [data-bb-chat-ui-fluid-input], [data-bb-chat-ui-fluid-panel-layer], [data-bb-chat-ui-voice-stop-symbol]) { transition-duration:${FLUID_COMPOSER_MORPH_MS}ms; }
html [data-bb-plugin="composer"] [data-bb-chat-ui-fluid-composer] [data-bb-chat-ui-fluid-toggle-glyph]::before,
html [data-bb-plugin="composer"] [data-bb-chat-ui-fluid-composer] [data-bb-chat-ui-fluid-toggle-glyph]::after { transition-duration:${FLUID_COMPOSER_MORPH_MS}ms; }
html [data-bb-plugin="composer"] [data-bb-chat-ui-fluid-composer] [data-bb-chat-ui-voice-actions][data-active="true"] > button { transition-duration:520ms,520ms,520ms,300ms; }
html [data-bb-plugin="composer"] [data-bb-chat-ui-fluid-composer] [data-bb-chat-ui-voice-waveform] { transition-duration:220ms; }
html [data-bb-plugin="composer"] [data-bb-chat-ui-fluid-composer] [data-bb-chat-ui-voice-actions][data-split="true"] > button::before,
html [data-bb-plugin="composer"] [data-bb-chat-ui-fluid-composer] [data-bb-chat-ui-voice-actions][data-split="true"] > [data-bb-chat-ui-voice-neck] { animation-duration:520ms; }
`;

type FluidStyleOwner={style:HTMLStyleElement;count:number;previous:string|null};
const fluidStyleOwners=new WeakMap<Document,FluidStyleOwner>();

// 같은 문서의 활성 입력기끼리만 스타일을 공유하며 마지막 해제는 즉시 처리한다.
export function injectFluidComposer(document: Document): () => void {
  const attribute='data-bb-chat-ui-fluid-mode';
  let installed=fluidStyleOwners.get(document);
  if(!installed){
    const previous=document.documentElement.getAttribute(attribute);
    document.documentElement.setAttribute(attribute,'');
    const style=document.createElement('style');style.id='bb-chat-ui-fluid-composer';style.textContent=fluidComposerCss;
    document.head.append(style);
    installed={style,count:0,previous};fluidStyleOwners.set(document,installed);
  }
  const owner=installed;owner.count++;
  let released=false;
  return()=>{
    if(released)return;released=true;
    if(--owner.count!==0)return;
    owner.style.remove();fluidStyleOwners.delete(document);
    if(owner.previous===null)document.documentElement.removeAttribute(attribute);
    else document.documentElement.setAttribute(attribute,owner.previous);
  };
}

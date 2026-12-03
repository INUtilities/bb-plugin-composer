// BB SDK 경계만 대체한다. 편집기와 스타일은 제품 app.tsx에서 불러온다.
import { createContext, useContext, useState, type ComponentPropsWithoutRef, type ReactNode } from "react";
import type { ComposerAttachment, ComposerMention, ExperimentalComposerRendererApi } from "@get-bb/plugin-sdk/app";

const scope = { kind: "thread", threadId: "thr_benchmark" } as const;
const idleSearch = { status: "idle", refreshing: false, groups: [], search() {} };
const Empty = () => null;
const contributions = { popups: [], plusMenuItems: [], sendMenuItems: [], Actions: Empty, Popup: Empty, MenuEntry: Empty };
const providers = { status: "ready", providers: [] };
const settings = { values: {}, isLoading: false };
const noSend = () => { throw new Error("벤치마크에서는 메시지를 보내지 않습니다."); };

export type Draft = { text: string; mentions: readonly ComposerMention[] };
export type Sources = ExperimentalComposerRendererApi["decorationSources"];
export type HostState = { draft: Draft; decorationSources: Sources; isRunning: boolean };
type FixtureApi = { update: (patch: Partial<HostState>) => void; draft: Draft; files: readonly File[] };
export let fixture: FixtureApi;

type HostContext = {
  renderer: ExperimentalComposerRendererApi;
  composer: { key: string; scope: typeof scope; draft: Draft; replace: (draft: Draft) => void; submit: typeof noSend };
};
const Context = createContext<HostContext | null>(null);
function host() {
  const value = useContext(Context);
  if (value === null) throw Error("벤치마크 호스트가 필요합니다.");
  return value;
}

export function Host({ children, initial }: { children: ReactNode; initial: HostState }) {
  const [state, setState] = useState(initial);
  const [attachments, setAttachments] = useState<ComposerAttachment[]>([]);
  const [files, setFiles] = useState<File[]>([]);
  const replace = (draft: Draft) => setState(current => ({ ...current, draft }));
  fixture = { update: patch => setState(current => ({ ...current, ...patch })), draft: state.draft, files };
  const renderer: ExperimentalComposerRendererApi = {
    key: "benchmark",
    inputLocked: false,
    focusComposerShortcut: null,
    decorationSources: state.decorationSources,
    view: {
      scope,
      layout: "expanded",
      draft: { text: state.draft.text, isEmpty: !state.draft.text && !attachments.length, attachmentCount: attachments.length },
      run: { isRunning: state.isRunning, isSubmitting: false },
    },
    input: {
      surface: "thread",
      autoFocus: false,
      mentionTriggers: [],
      commandTriggers: [],
      resolveMentionLink: () => null,
      mentionMenuPlacement: "top",
      promptActions: [],
      submission: {
        isRunning: state.isRunning,
        enter: { kind: "send", requiresInput: true, shortcut: { ariaKeyshortcuts: "Enter", label: "Enter" }, run: noSend },
        modifier: null,
        showModifierInMenu: false,
      },
      attachments: {
        items: attachments,
        onAttachFiles: async added => {
          setFiles(current => [...current, ...added]);
          const items: ComposerAttachment[] = added.map(file => ({
            type: "localFile", hostId: "benchmark", path: "/" + file.name, name: file.name, mimeType: file.type,
          }));
          setAttachments(current => [...current, ...items]);
          return items;
        },
        onUpdate: update => setAttachments(current => [...update(current)]),
      },
    },
    threadLinks: { parse: () => null, cached: () => null, resolve: async () => {} },
    clipboard: { readMessage: () => null, readMessageImage: async () => { throw Error("Unexpected clipboard image"); } },
    dispatchAppCommandKey: () => false,
    showError: message => { throw Error(message); },
    attachmentSrc: () => "",
  };
  return <Context.Provider value={{ renderer, composer: { key: renderer.key, scope, draft: state.draft, replace, submit: noSend } }}>{children}</Context.Provider>;
}

export const definePluginApp = (setup: unknown) => setup;
export const useComposer = () => host().composer;
export const useSdk = () => ({});
export const useSettings = () => settings;
export const experimental_useComposerRenderer = () => host().renderer;
export const experimental_useComposerContributions = () => contributions;
export const experimental_useComposerCommandSearch = () => idleSearch;
export const experimental_useComposerMentionSearch = () => idleSearch;
export const experimental_useProviders = () => providers;
export const experimental_readPromptMentionClipboard = () => null;
export const experimental_describePromptMention = () => null;
export const experimental_writePromptMentionClipboard = Empty;
export const experimental_ComposerRoot = Empty;
export const experimental_FailedVoiceRecordings = Empty;
export const experimental_ImageLightbox = Empty;
export const experimental_PromptMentionIcon = Empty;
export const experimental_ProviderIcon = Empty;
export const experimental_Icon = ({ name, ...props }: ComponentPropsWithoutRef<"span"> & { name: string }) => <span {...props} data-icon={name} />;
export const experimental_ShortcutHint = Empty;
export const experimental_VoiceInputButton = Empty;
export const experimental_VoiceRecordingBar = Empty;
export const experimental_promptMentionClipboardAttributes = () => ({});
export const experimental_useThreadTitleDisplayText = () => null;
export const experimental_PluginIcon = Empty;
export const experimental_ThreadTitleText = Empty;

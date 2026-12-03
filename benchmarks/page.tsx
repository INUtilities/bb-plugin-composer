import { createRoot } from "react-dom/client";
import "./runtime";
import type { Composer as ProductComposer } from "../app";
import { Host, fixture, type Sources } from "./host";

const target = document.querySelector<HTMLElement>("#composer")!;
let Composer: typeof ProductComposer;
const plain = Array.from({ length: 240 }, (_, i) => `작업 기록 ${i + 1}  변경 사항을 확인하고 다음 답변을 이어서 작성합니다.`).join("\n");
const marked = Array.from({ length: 540 }, (_, i) => `TODO ${i + 1}  검토할 변경 사항과 관련 경로를 확인합니다.`).join("\n");
const table = Array.from({ length: 1100 }, (_, i) => `${i + 1}\t택배 조회\t처리 중\t비고 없음`).join("\n");
const sources = (word: string, generation: number): Sources => [{
  id: "fixture",
  generation,
  effects: [{
    id: "task",
    className: "benchmark-highlight",
    match(text: string) {
      return Array.from(text.matchAll(new RegExp(word, "g")), match => ({ from: match.index, to: match.index + word.length }));
    },
  }],
}];

function mount(text: string, decorationSources: Sources = []) {
  createRoot(target).render(<Host initial={{ draft: { text, mentions: [] }, decorationSources, isRunning: false }}><Composer /></Host>);
}

function editor() {
  return target.querySelector<HTMLElement>(".ProseMirror");
}

Object.assign(window, {
  benchmark: {
    async load() {
      const url = new URL("./dist/app.js", location.href);
      ({ Composer } = await import(url.href));
    },
    setup(scenario: string) {
      if (scenario === "initial-render") return;
      if (scenario === "restore-draft") return;
      mount(scenario === "host-update" ? marked : scenario === "typing" ? plain : "이 문구를 표로 교체합니다.", scenario === "host-update" ? sources("TODO", 1) : []);
    },
    run(scenario: string) {
      if (scenario === "initial-render") mount("");
      if (scenario === "restore-draft") mount(marked, sources("TODO", 1));
      if (scenario === "host-update") fixture.update({ decorationSources: sources("관련", 2), isRunning: true });
      if (scenario === "paste-table") {
        const clipboardData = new DataTransfer();
        clipboardData.setData("text/plain", table);
        clipboardData.setData("text/html", "<table>" + table.split("\n").map(line => "<tr><td>" + line.replaceAll("\t", "</td><td>") + "</td></tr>").join("") + "</table>");
        editor()!.dispatchEvent(new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData }));
      }
    },
    async ready(scenario: string, baseline = false) {
      const expected = scenario === "typing" ? plain : scenario === "paste-table" ? "이 문구를 표로 교체합니다." : marked;
      const deadline = performance.now() + 5000;
      while (performance.now() < deadline) {
        const input = editor();
        const ready = input && (baseline
          ? fixture.draft.text === expected && (scenario !== "host-update" || !!input.querySelector(".benchmark-highlight"))
          : scenario === "initial-render" || scenario === "restore-draft"
            ? scenario === "initial-render" || input.querySelectorAll(".benchmark-highlight").length === 540
            : scenario === "paste-table"
              ? fixture.files.length === 1 && fixture.draft.text === "" && target.textContent?.includes("Pasted text.txt")
              : scenario === "host-update"
                ? input.querySelector(".benchmark-highlight")?.textContent === "관련"
                : fixture.draft.text === plain + " 초안을 검토했습니다.");
        if (ready) {
          // 완료 조건에 마지막 스타일·배치 계산도 포함한다.
          input.getBoundingClientRect();
          return;
        }
        await new Promise(requestAnimationFrame);
      }
      throw new Error(`${scenario} 완료 조건 실패: ${editor()?.textContent?.slice(-80)} / ${fixture?.files.length}`);
    },
    endOfDraft() {
      const input = editor()!;
      input.focus();
      const selection = getSelection()!;
      selection.selectAllChildren(input);
      selection.collapseToEnd();
    },
    selectDraft() {
      const input = editor()!;
      input.focus();
      getSelection()!.selectAllChildren(input);
    },
    async verify(scenario: string) {
      if (scenario === "restore-draft" && fixture.draft.text !== marked) throw Error("초안 불일치");
      if (scenario === "paste-table" && await fixture.files[0]?.text() !== table) throw Error("첨부 내용 불일치");
      if (scenario === "host-update") {
        const spans = Array.from(editor()!.querySelectorAll(".benchmark-highlight"));
        if (fixture.draft.text !== marked || spans.length !== 540 || spans.some(span => span.textContent !== "관련")) {
          throw Error("상태 갱신 결과 불일치");
        }
      }
    },
    pastedTextRestored() {
      return fixture.draft.text === table && !target.textContent?.includes("Pasted text.txt");
    },
  },
});

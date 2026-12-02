# Composer 성능 측정

로컬 Chromium의 합성 BB 호스트에 `bb plugin build`가 만든 제품 번들을 연결한다. BB가 공유하는 React와 UI 라이브러리를 호스트에서 미리 준비하고, 실제 Tiptap 편집기를 실행한다. 메시지 전송은 테스트에서 호출할 수 없고 첨부는 브라우저 메모리에만 둔다.

| 시나리오 | 측정 범위 |
| --- | --- |
| 빈 입력창 열기 | 로컬 JS 번들 로드 시작부터 빈 편집기의 DOM과 배치가 준비될 때까지 |
| 긴 초안 복원 | 540줄 작업 기록을 열어 전체 초안과 540개 강조 표시가 나타날 때까지 |
| 긴 초안 이어 쓰기 | 240줄 초안 끝에 한글 문장을 글자 단위로 입력해 호스트 초안에 모두 반영될 때까지 |
| 큰 표 붙여넣기 | 선택한 문장을 1,100행 표로 교체해 텍스트 파일이 첨부되고 선택 문장이 사라질 때까지 |
| 호스트 상태 갱신 | 이미 열린 540줄 초안의 실행 상태와 강조 규칙을 바꿔 새 강조 표시가 반영될 때까지 |

각 시나리오를 브라우저의 새 컨텍스트에서 실행한다. 두 가지 버전은 ABBA 순서로 교차 실행한다. 최초 2라운드는 예열하고 나머지 라운드의 중앙값을 사용한다. 기본 12라운드다. 데스크톱 뷰포트는 1280×800이고 모션 줄이기를 켠다. 합계는 시나리오별 경과 시간 중앙값의 합이다. 개선율은 `(이전 합계 - 이후 합계) / 이전 합계 × 100`으로 계산한다. 브라우저 렌더러의 작업 시간인 `TaskDuration`은 별도로 기록한다.

완료 조건에 DOM 배치 읽기를 포함한다. 시간 측정 뒤 긴 초안과 첨부 원문을 비교하고 전체 강조 표시가 새 규칙을 따르는지 확인한다. 표 첨부는 첫 측정 라운드 뒤 실행 취소와 다시 실행도 검사한다. 이 수치는 로컬 자동화 경과 시간이다. 실제 BB 네트워크와 파일 업로드, iPhone 한글 IME는 측정 범위 밖이다.

## 다시 실행

Node.js 24와 `bb` CLI가 있는 환경에서 실행한다. Playwright는 제품 의존성과 분리해 설치할 수 있다. `BB_CLI`로 빌드에 사용할 CLI 경로를 지정할 수 있다.

```bash
npm ci
npm install --prefix /tmp/composer-bench-deps --no-save playwright@1.65.1
/tmp/composer-bench-deps/node_modules/.bin/playwright install chromium
PLAYWRIGHT_MODULE=/tmp/composer-bench-deps/node_modules/playwright \
  BENCH_CAPTURE=1 node benchmarks/run.mjs ./benchmark-results e8a6e5e HEAD
```

`HEAD` 대신 비교할 커밋을 지정한다. 미커밋 코드 확인에는 `WORKTREE`를 쓸 수 있다. `results.json`에 개별 표본, 중앙값, 합계, 개선율을 저장한다. `BENCH_CAPTURE=1`은 비교 대상의 desktop·phone 모사 캡처를 추가로 저장한다. Chromium 경로를 직접 지정하려면 `CHROMIUM_EXECUTABLE`을 사용한다. CPU 프로파일이 필요하면 단일 커밋에 `BENCH_PROFILE=1`을 사용한다. 프로파일 실행에는 수집 비용이 함께 들어간다.

import { execFileSync } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, rm, stat, symlink, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { arch, cpus, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const root = resolve(import.meta.dirname, "..");
const output = resolve(process.argv[2] || "benchmark-results");
const revisions = process.argv.slice(3);
if (!revisions.length) revisions.push("HEAD");
const rounds = Number(process.env.BENCH_ROUNDS || 12);
if (!Number.isInteger(rounds) || rounds < 4 || rounds % 4) throw Error("BENCH_ROUNDS는 4의 배수여야 합니다.");
const scenarios = ["initial-render", "restore-draft", "typing", "paste-table", "host-update"];
const temp = await mkdtemp(join(tmpdir(), "composer-benchmark-"));
const git = (...args) => execFileSync("git", args, { cwd: root, maxBuffer: 32 * 1024 * 1024 });
const builder = process.env.BB_CLI || "bb";
const builderVersion = execFileSync(builder, ["--version"], { encoding: "utf8" }).trim();
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_EXECUTABLE,
  args: ["--allow-file-access-from-files"],
});
const report = {
  browser: browser.version(), node: process.version, cpu: cpus()[0].model, arch: arch(),
  bundle: "bb plugin build", builderVersion, rounds, warmupRounds: 2, unit: "ms", viewport: { width: 1280, height: 800 },
  reducedMotion: "reduce", variants: [],
};

try {
  await mkdir(output, { recursive: true });
  const productFiles = ["app.tsx", "server.ts", "lib", "composer", "package.json", "tsconfig.json"];
  for (const ref of revisions) {
    const revision = git("rev-parse", ref === "WORKTREE" ? "HEAD" : ref).toString().trim();
    const directory = join(temp, String(report.variants.length));
    await mkdir(directory);
    if (ref === "WORKTREE") {
      for (const name of productFiles) await cp(join(root, name), join(directory, name), { recursive: true });
    } else {
      execFileSync("tar", ["-x", "-C", directory], { input: git("archive", revision, ...productFiles) });
    }
    await symlink(join(root, "node_modules"), join(directory, "node_modules"));
    await mkdir(join(directory, "benchmarks"));
    for (const name of ["page.tsx", "host.tsx", "runtime.ts"]) await writeFile(join(directory, "benchmarks", name), await readFile(join(import.meta.dirname, name)));
    execFileSync(builder, ["plugin", "build", "."], { cwd: directory, stdio: "pipe" });
    const bundleBytes = (await stat(join(directory, "dist", "app.js"))).size;
    await build({
      absWorkingDir: directory, entryPoints: ["benchmarks/page.tsx"], bundle: true, minify: true, keepNames: Boolean(process.env.BENCH_PROFILE), jsx: "automatic",
      format: "iife", outfile: "page.js", define: { "process.env.NODE_ENV": '"production"' },
    });
    await writeFile(join(directory, "index.html"), `<!doctype html><html><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="dist/app.css">
      <style>body{font:16px system-ui;margin:0} main{width:min(800px,100%);margin:auto;position:fixed;bottom:1rem;left:0;right:0}</style></head>
      <body><main id="composer" data-bb-plugin="composer"></main></body></html>`);
    report.variants.push({ ref, revision, directory, bundleBytes, samples: Object.fromEntries(scenarios.map(name => [name, []])) });
  }

  for (let round = -2; round < rounds; round++) {
    const reverse = ((round + 4) % 4 === 1 || (round + 4) % 4 === 2);
    const variants = reverse ? [...report.variants].reverse() : report.variants;
    for (const variant of variants) {
      for (const scenario of scenarios) {
        const context = await browser.newContext({ viewport: report.viewport, reducedMotion: report.reducedMotion });
        const page = await context.newPage();
        const errors = [];
        page.on("pageerror", error => errors.push(error));
        const cdp = await context.newCDPSession(page);
        await cdp.send("Performance.enable");
        const metric = async () => {
          const { metrics } = await cdp.send("Performance.getMetrics");
          return metrics.find(({ name }) => name === "TaskDuration").value * 1000;
        };
        try {
          await page.goto(pathToFileURL(join(variant.directory, "index.html")).href);
          await page.addScriptTag({ url: "./page.js" });
          const load = () => page.evaluate(() => window.benchmark.load());
          if (scenario !== "initial-render") {
            await load();
            await page.evaluate(name => window.benchmark.setup(name), scenario);
            if (scenario !== "restore-draft") {
              await page.evaluate(name => window.benchmark.ready(name, true), scenario);
              if (scenario === "typing") await page.evaluate(() => window.benchmark.endOfDraft());
              if (scenario === "paste-table") await page.evaluate(() => window.benchmark.selectDraft());
            }
          }
          await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
          const profile = process.env.BENCH_PROFILE && round === 0;
          if (profile) {
            await cdp.send("Profiler.enable");
            await cdp.send("Profiler.start");
          }
          const before = await metric();
          const start = performance.now();
          if (scenario === "initial-render") await load();
          if (scenario === "typing") {
            for (const letter of " 초안을 검토했습니다.") await page.keyboard.insertText(letter);
          } else {
            await page.evaluate(name => window.benchmark.run(name), scenario);
          }
          await page.evaluate(name => window.benchmark.ready(name), scenario);
          const elapsed = performance.now() - start;
          const work = await metric() - before;
          if (profile) {
            const result = await cdp.send("Profiler.stop");
            await writeFile(join(output, variant.revision.slice(0, 7) + "-" + scenario + ".cpuprofile"), JSON.stringify(result.profile));
          }
          await page.evaluate(name => window.benchmark.verify(name), scenario);
          if (scenario === "paste-table" && round === 0) {
            await page.keyboard.press("Control+z");
            await page.waitForFunction(() => window.benchmark.pastedTextRestored(), undefined, { timeout: 5000 });
            await page.keyboard.press("Control+Shift+z");
            await page.evaluate(() => window.benchmark.ready("paste-table"));
          }
          if (errors.length) throw new AggregateError(errors, scenario);
          if (round >= 0) variant.samples[scenario].push({ work, elapsed });
        } finally {
          await context.close();
        }
      }
    }
    process.stderr.write(`측정 ${round + 1}/${rounds}\n`);
  }
  const median = values => {
    const sorted = [...values].sort((a, b) => a - b);
    return (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2;
  };
  for (const variant of report.variants) {
    variant.medians = Object.fromEntries(Object.entries(variant.samples).map(([name, samples]) => [name, {
      work: median(samples.map(sample => sample.work)),
      elapsed: median(samples.map(sample => sample.elapsed)),
    }]));
    variant.total = Object.values(variant.medians).reduce(({ work, elapsed }, sample) => ({
      work: work + sample.work, elapsed: elapsed + sample.elapsed,
    }), { work: 0, elapsed: 0 });
  }
  if (report.variants.length === 2) {
    const [before, after] = report.variants;
    const row = (scenario, a, b) => ({
      scenario,
      before: a.elapsed,
      after: b.elapsed,
      reduction: (a.elapsed - b.elapsed) / a.elapsed * 100,
      beforeWork: a.work,
      afterWork: b.work,
      workReduction: (a.work - b.work) / a.work * 100,
    });
    report.comparison = scenarios.map(name => row(name, before.medians[name], after.medians[name]));
    report.comparison.push(row("total", before.total, after.total));
  }
  const { variants, ...metadata } = report;
  const results = { ...metadata, variants: variants.map(({ directory, ...variant }) => variant) };
  await writeFile(join(output, "results.json"), JSON.stringify(results, null, 2) + "\n");
  console.log(JSON.stringify(report.variants.map(({ revision, ref, medians, total }) => ({ revision, ref, medians, total })), null, 2));
  if (process.env.BENCH_CAPTURE) {
    const variant = report.variants.at(-1);
    for (const [name, options] of [
      ["desktop", { viewport: report.viewport }],
      ["phone", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }],
    ]) {
      const context = await browser.newContext({ ...options, reducedMotion: report.reducedMotion });
      try {
        const page = await context.newPage();
        await page.goto(pathToFileURL(join(variant.directory, "index.html")).href);
        await page.addScriptTag({ url: "./page.js" });
        await page.evaluate(() => window.benchmark.load());
        await page.evaluate(() => window.benchmark.run("restore-draft"));
        await page.evaluate(() => window.benchmark.ready("restore-draft"));
        const form = page.locator("form[data-bb-composer-device]");
        const expected = name === "phone" ? "phone" : "desktop";
        if (await form.getAttribute("data-bb-composer-device") !== expected) throw Error(expected + " 기기 판정 실패");
        await page.screenshot({ path: join(output, expected + ".png") });
      } finally {
        await context.close();
      }
    }
  }
} finally {
  await browser.close();
  await rm(temp, { recursive: true, force: true });
}

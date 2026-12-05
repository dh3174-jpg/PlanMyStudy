import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";

function load(file, dependencies = {}, globals = {}) {
  const source = ts.transpileModule(readFileSync(new URL(file, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const exports = {};
  vm.runInNewContext(source, {
    exports, Error, ...globals,
    require(name) {
      if (name === "server-only") return {};
      if (name in dependencies) return dependencies[name];
      throw new Error(`Unexpected dependency ${name}`);
    },
  });
  return exports;
}
const contracts = load("../lib/study-plan.ts");
const inputs = { courses: "Microeconomics", examDates: "Nov 12, 2026", hardestSubjects: "Microeconomics", availability: "Monday 6–9 PM", productiveTime: "Evening", notes: "" };
// Test fixture only; the application never substitutes generated responses.
const plan = { title: "Study Plan", summary: "Focused review", schedule: [{ day: "Monday", time: "6–7 PM", course: "Microeconomics", activity: "Review practice problems" }] };
const output = { recommendedPlan: "balanced", recommendationReason: "Matches the available time", balanced: plan, intensive: plan, flexible: plan };
function runner(fetch, delays = [], env = { GEMINI_API_KEY: "test-only" }, logs = []) {
  return load("../lib/gemini.ts", {
    "@/lib/study-plan": contracts,
    "node:timers/promises": { setTimeout: async ms => { delays.push(ms); } },
  }, {
    process: { env }, console: { error: message => logs.push(message) }, fetch, AbortSignal, JSON,
  }).executeStudyChain;
}
const response = (text, finishReason = "STOP") => ({ ok: true, json: async () => ({ candidates: [{ finishReason, content: { parts: [{ text }] } }] }) });

test("input validation rejects missing fields, invalid preferences, and oversized data", () => {
  assert.equal(contracts.validateInputs(inputs).courses, "Microeconomics");
  for (const invalid of [{ ...inputs, courses: " " }, { ...inputs, productiveTime: "Night" }, { ...inputs, availability: "x".repeat(6001) }, null]) {
    assert.throws(() => contracts.validateInputs(invalid));
  }
});
test("structured output validation rejects missing plans, invalid recommendations and empty schedules", () => {
  assert.equal(contracts.isStudyOutput(output), true);
  for (const invalid of [{ ...output, flexible: null }, { ...output, recommendedPlan: "other" }, { ...output, balanced: { ...plan, schedule: [] } }, { ...output, recommendationReason: "" }]) {
    assert.equal(contracts.isStudyOutput(invalid), false);
  }
});
test("steps run sequentially with original inputs, own prompt and immediate previous result", async () => {
  const requests = [];
  let active = false;
  const execute = runner(async (_url, options) => {
    assert.equal(active, false);
    active = true;
    const body = JSON.parse(options.body);
    requests.push(body);
    await new Promise(resolve => setTimeout(resolve, 5));
    active = false;
    return response(requests.length === 1 ? "Priority analysis" : requests.length === 2 ? "Allocated time" : JSON.stringify(output));
  });
  const result = await execute([{ prompt_text: "Rank courses" }, { prompt_text: "Allocate" }, { prompt_text: "Format" }], inputs);
  assert.equal(result.recommendedPlan, "balanced");
  const messages = requests.map(body => JSON.parse(body.contents[0].parts[0].text));
  assert.equal(messages[0].previousStepResult, null);
  assert.equal(messages[1].previousStepResult, "Priority analysis");
  assert.equal(messages[2].previousStepResult, "Allocated time");
  assert.deepEqual(messages.map(message => message.prompt), ["Rank courses", "Allocate", "Format"]);
  assert.ok(messages.every(message => message.originalInputs.courses === inputs.courses));
  assert.equal(requests[0].generationConfig.responseMimeType, undefined);
  assert.equal(requests[2].generationConfig.responseMimeType, "application/json");
});
test("temporary provider errors retry only the failing step with the original request", async () => {
  for (const failures of [[503], [429, 502]]) {
    const requests = [];
    const delays = [];
    const execute = runner(async (_url, request) => {
      requests.push(request);
      if (requests.length === 1) return response("Priority analysis");
      if (requests.length <= failures.length + 1) return providerFailure(failures[requests.length - 2]);
      return response(JSON.stringify(output));
    }, delays);
    assert.deepEqual(await execute([{ prompt_text: "One" }, { prompt_text: "Two" }], inputs), output);
    assert.equal(requests.length, failures.length + 2);
    assert.deepEqual(delays, [1000, 2000].slice(0, failures.length));
    assert.ok(requests.slice(1).every(request => request === requests[1]));
    assert.equal(JSON.parse(JSON.parse(requests[1].body).contents[0].parts[0].text).previousStepResult, "Priority analysis");
  }
});

const providerFailure = status => ({
  ok: false,
  status,
  json: () => assert.fail("Provider error body must not be read"),
});

test("exhausted provider retries return a friendly error and never advance to the next step", async () => {
  let calls = 0;
  const delays = [];
  const execute = runner(async () => { calls++; return providerFailure(503); }, delays);
  await assert.rejects(execute([{ prompt_text: "One" }, { prompt_text: "Two" }], inputs), /couldn’t finish.*Your information is still here/);
  assert.equal(calls, 3);
  assert.deepEqual(delays, [1000, 2000]);
});

test("auth, request, model, and unknown JavaScript errors fail immediately", async () => {
  for (const status of [400, 401, 403, 404, 422]) {
    let calls = 0;
    const delays = [];
    const execute = runner(async () => { calls++; return providerFailure(status); }, delays);
    const expected = [401, 403, 404].includes(status) ? /AI generation is temporarily unavailable/ : /No run was saved/;
    await assert.rejects(execute([{ prompt_text: "One" }], inputs), expected);
    assert.equal(calls, 1);
    assert.deepEqual(delays, []);
  }
  let calls = 0;
  const execute = runner(async () => { calls++; throw new Error("private error"); });
  await assert.rejects(execute([{ prompt_text: "One" }], inputs), /Could not reach Gemini/);
  assert.equal(calls, 1);
});

test("a coded temporary network failure is retried", async () => {
  let calls = 0;
  const delays = [];
  const execute = runner(async () => {
    if (++calls === 1) throw new TypeError("fetch failed", { cause: { code: "ECONNRESET" } });
    return response(JSON.stringify(output));
  }, delays);
  assert.deepEqual(await execute([{ prompt_text: "One" }], inputs), output);
  assert.deepEqual(delays, [1000]);
});
test("empty chains, truncated responses and malformed outputs fail", async () => {
  await assert.rejects(runner(async () => response("unused"))([], inputs), /at least one/);
  await assert.rejects(runner(async () => response(JSON.stringify(output), "MAX_TOKENS"))([{ prompt_text: "One" }], inputs), /incomplete/);
  await assert.rejects(runner(async () => response("not JSON"))([{ prompt_text: "One" }], inputs), /not valid JSON/);
  await assert.rejects(runner(async () => response("{}"))([{ prompt_text: "One" }], inputs), /missing required/);
});

function actionHarness({ legacy = false, failGeneration = false, failSave = false, denyAuth = false, execute = async () => output } = {}) {
  const calls = [];
  let generated = 0;
  const supabase = { from(table) {
    const query = { table, filters: [], operation: "select" };
    calls.push(query);
    const result = () => {
      if (table === "prompt_chains") return { data: legacy ? null : { id: 7, name: "Midterm" }, error: null };
      if (table === "prompt_chain_steps") return { data: [{ id: 1, prompt_text: "Analyze" }, { id: 2, prompt_text: "Format" }], error: null };
      return { data: failSave ? null : { id: 42, ...query.values }, error: failSave ? {} : null };
    };
    const builder = {
      select() { return builder; }, eq(key, value) { query.filters.push([key, value]); return builder; },
      order(key) { (query.order ??= []).push(key); return builder; },
      insert(values) { query.operation = "insert"; query.values = values; return builder; },
      single() { return Promise.resolve(result()); },
      then(resolve, reject) { return Promise.resolve(result()).then(resolve, reject); },
    };
    return builder;
  } };
  const shared = load("../lib/run-study-chain.ts", {
    "@/lib/workspace": { WORKSPACE: "plan-my-study" },
    "@/lib/study-plan": contracts,
    "@/lib/gemini": { executeStudyChain: async (...args) => { generated++; if (failGeneration) throw new Error("Generation failed"); return execute(...args); } },
  });
  const actions = load("../app/run-actions.ts", {
    "@/lib/run-study-chain": shared,
    "next/cache": { revalidatePath() {} },
    "@/lib/auth": { requireSuperadmin: async () => { if (denyAuth) throw new Error("Denied"); return { supabase, user: { id: "real-user" } }; } },
    "@/lib/workspace": { WORKSPACE: "plan-my-study" },
    "@/lib/study-plan": contracts,
    "@/lib/gemini": { executeStudyChain: async () => { generated++; if (failGeneration) throw new Error("Generation failed"); return output; } },
  });
  return { calls, generated: () => generated, run: actions.runChain };
}
test("missing or blank Gemini credentials are logged on the server and return only a friendly action error", async () => {
  for (const env of [{}, { GEMINI_API_KEY: "   " }]) {
    const logs = [];
    const execute = runner(() => assert.fail("Gemini must not be called without a key"), [], env, logs);
    const h = actionHarness({ execute });
    const result = await h.run(7, inputs);
    assert.equal(result.error, "AI generation is temporarily unavailable. Please try again later.");
    assert.equal(logs.length, 1);
    assert.match(logs[0], /Set GEMINI_API_KEY on the server/);
    assert.ok(h.calls.every(query => query.operation !== "insert"));
  }
});
test("generation rejects unauthorized users and foreign workspaces before provider work", async () => {
  const denied = actionHarness({ denyAuth: true });
  await assert.rejects(denied.run(7, inputs), /Denied/);
  assert.equal(denied.calls.length, 0);
  const legacy = actionHarness({ legacy: true });
  assert.match((await legacy.run(7, inputs)).error, /not available in PlanMyStudy/);
  assert.equal(legacy.generated(), 0);
  assert.equal(legacy.calls.length, 1);
  assert.ok(legacy.calls[0].filters.some(([key, value]) => key === "workspace" && value === "plan-my-study"));
});
test("successful runs use authenticated user, ordered steps, verified workspace and only existing columns", async () => {
  const h = actionHarness();
  assert.equal((await h.run(7, { ...inputs, user_id: "attacker" })).run.id, 42);
  assert.equal(h.calls[1].order.join(","), "step_order,id");
  const writes = h.calls.filter(query => query.operation === "insert");
  assert.equal(writes.length, 1);
  assert.equal(writes[0].values.user_id, "real-user");
  assert.equal(writes[0].values.prompt_chain_id, 7);
  assert.deepEqual(Object.keys(writes[0].values).sort(), ["input_data", "output_data", "prompt_chain_id", "user_id"]);
  assert.equal(writes[0].values.input_data.chainName, "Midterm");
  assert.equal(h.calls.filter(query => query.table === "prompt_chains").length, 2);
});
test("failed generation never inserts a run; failed persistence reports failure", async () => {
  const failed = actionHarness({ failGeneration: true });
  assert.match((await failed.run(7, inputs)).error, /Generation failed/);
  assert.ok(failed.calls.every(query => query.operation !== "insert"));
  assert.match((await actionHarness({ failSave: true }).run(7, inputs)).error, /could not be saved/);
});

test("the shared runner saves exactly one completed run after retries and zero after exhaustion", async () => {
  for (const exhausted of [false, true]) {
    let requests = 0;
    const h = actionHarness({ execute: runner(async () => {
      requests++;
      if (requests === 1) return response("Priority analysis");
      if (exhausted || requests === 2) return providerFailure(504);
      return response(JSON.stringify(output));
    }) });
    const result = await h.run(7, inputs);
    const writes = h.calls.filter(query => query.operation === "insert");
    if (exhausted) {
      assert.match(result.error, /couldn’t finish/);
      assert.equal(requests, 4);
      assert.equal(writes.length, 0);
    } else {
      assert.equal(result.run.id, 42);
      assert.equal(requests, 3);
      assert.equal(writes.length, 1);
      assert.deepEqual(writes[0].values.output_data, output);
    }
  }
});

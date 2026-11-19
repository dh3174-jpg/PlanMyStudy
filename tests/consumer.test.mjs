import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as jsxRuntime from "react/jsx-runtime";

function load(file, dependencies = {}, globals = {}) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(readFileSync(new URL(file, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
  }).outputText, { exports, Error, Date, ...globals, require(name) {
    if (name === "server-only") return {};
    if (name in dependencies) return dependencies[name];
    throw new Error(`Unexpected dependency ${name}`);
  } });
  return exports;
}
const redirect = path => { throw new Error(`Redirect:${path}`); };
function authHarness(user, profile, profileError = null) {
  const query = { select: () => query, eq: () => query, single: async () => ({ data: profile, error: profileError }) };
  const supabase = { auth: { getUser: async () => ({ data: { user }, error: null }) }, from: () => query };
  const auth = load("../lib/auth.ts", { "next/navigation": { redirect }, "@/lib/supabase/server": { createClient: async () => supabase } });
  return { auth, supabase };
}
test("root sends anonymous visitors to login and authenticated students/admins to their landing routes", async () => {
  for (const [user, profile, destination] of [[null, null, "/login"], [{ id: "u" }, { is_superadmin: false }, "/home"], [{ id: "u" }, { is_superadmin: true }, "/admin"], [{ id: "u" }, null, "/home"]]) {
    const { auth } = authHarness(user, profile);
    const root = load("../app/page.tsx", { "next/server": { connection: async () => {} }, "next/navigation": { redirect }, "@/lib/auth": auth });
    await assert.rejects(root.default(), error => error.message === `Redirect:${destination}`);
  }
});
test("consumer guard does not require a profile or superadmin role", async () => {
  const { auth, supabase } = authHarness({ id: "student" }, null);
  assert.equal((await auth.requireUser()).user.id, "student");
  assert.equal(await auth.userLandingPath(supabase, "student"), "/home");
  await assert.rejects(auth.requireSuperadmin(), /unauthorized/);
});

function runReader(rows, error = null) {
  const calls = [];
  const supabase = { from(table) {
    const filters = [];
    const query = { table, filters };
    calls.push(query);
    let single = false;
    const result = () => {
      const matches = rows.filter(row => filters.every(([key, value]) => {
        if (key === "prompt_chains.workspace") return row.workspace === value;
        return row[key] === value;
      }));
      return { data: single ? matches[0] ?? null : matches, error };
    };
    const builder = { select(columns) { query.columns = columns; return builder; }, eq(key, value) { filters.push([key, value]); return builder; }, order() { return builder; }, limit() { return builder; }, maybeSingle() { single = true; return Promise.resolve(result()); }, then(resolve, reject) { return Promise.resolve(result()).then(resolve, reject); } };
    return builder;
  } };
  const helpers = load("../lib/consumer-runs.ts", { "@/lib/workspace": { WORKSPACE: "plan-my-study" } });
  return { ...helpers, supabase, calls };
}
const rows = [
  { id: 1, user_id: "student", workspace: "plan-my-study", input_data: { experience: "consumer" } },
  { id: 2, user_id: "other", workspace: "plan-my-study", input_data: { experience: "consumer" } },
  { id: 3, user_id: "student", workspace: "legacy", input_data: { experience: "consumer" } },
  { id: 4, user_id: "student", workspace: "plan-my-study", input_data: {} },
];
test("history returns only own runs in this workspace, including older runs", async () => {
  const h = runReader(rows);
  assert.deepEqual((await h.recentConsumerRuns(h.supabase, "student")).map(run => run.id), [1, 4]);
  assert.match(h.calls[0].columns, /prompt_chains!inner/);
});
test("saved-plan access rejects another owner, another workspace, invalid IDs, and missing runs", async () => {
  const h = runReader(rows);
  assert.equal((await h.ownWorkspaceRun(h.supabase, "student", 1)).id, 1);
  for (const id of [2, 3, 99, -1, NaN, 1.5]) assert.equal(await h.ownWorkspaceRun(h.supabase, "student", id), null);
  const failed = runReader([], { message: "RLS problem" });
  await assert.rejects(failed.recentConsumerRuns(failed.supabase, "student"), /could not be loaded/);
});
test("consumer workflow selects one Midterm Study Plan in the workspace and supports a pinned ID", async () => {
  for (const [value, rows, expected] of [[undefined, [{ id: 7 }], 7], [undefined, [{ id: 7 }, { id: 8 }], null], ["7", [{ id: 7 }], 7], ["-1", [], null]]) {
    const filters = [];
    const query = { select: () => query, eq: (key, filter) => { filters.push([key, filter]); return query; }, limit: async () => ({ data: rows, error: null }) };
    const config = load("../lib/consumer-workflows.ts", { "@/lib/workspace": { WORKSPACE: "plan-my-study" } }, { process: { env: { PLANMYSTUDY_CONSUMER_CHAIN_ID: value } } });
    const resolved = config.consumerWorkflowId({ from: () => query });
    if (expected) {
      assert.equal(await resolved, expected);
      assert.deepEqual(filters.slice(0, 2), [["workspace", "plan-my-study"], ["name", "Midterm Study Plan"]]);
      if (value) assert.deepEqual(filters[2], ["id", 7]);
    } else {
      await assert.rejects(resolved, /Midterm Study Plan/);
    }
  }
});
test("consumer workflow distinguishes invisible rows, duplicates, and denied database reads", async () => {
  for (const [result, expected] of [
    [{ data: [], error: null }, /No approved.*visible/],
    [{ data: [{ id: 7 }, { id: 8 }], error: null }, /More than one/],
    [{ data: null, error: { code: "42501", message: "private details" } }, /Database permissions prevented access/],
  ]) {
    const query = { select: () => query, eq: () => query, limit: async () => result };
    const config = load("../lib/consumer-workflows.ts", { "@/lib/workspace": { WORKSPACE: "plan-my-study" } }, {
      process: { env: {} },
      console: { warn() {}, error() {} },
    });
    await assert.rejects(config.consumerWorkflowId({ from: () => query }), expected);
  }
});
const contracts = load("../lib/study-plan.ts");
const inputs = load("../lib/consumer-inputs.ts", { "@/lib/study-plan": contracts });
function form() {
  const data = new FormData();
  for (const [key, value] of Object.entries({ courses: "Biology Midterm", examDate: "2026-11-20", availability: "Nov 18, 7–9 PM", topics: "Cell division", hardestSubjects: "Meiosis", productiveTime: "Evening", constraints: "Include breaks", chainId: "999", user_id: "attacker" })) data.set(key, value);
  return data;
}
test("consumer inputs map into the existing contract and reject missing topics or impossible dates", () => {
  const mapped = inputs.normalizeConsumerInputs(form());
  assert.match(mapped.notes, /Exam topics\/material:\nCell division/);
  assert.match(mapped.notes, /Additional constraints:\nInclude breaks/);
  assert.equal(mapped.examDates, "2026-11-20");
  const noPreference = form();
  noPreference.set("productiveTime", "No preference");
  assert.equal(inputs.normalizeConsumerInputs(noPreference).productiveTime, "No preference");
  assert.equal(mapped.user_id, undefined);
  for (const [key, value] of [["topics", " "], ["examDate", "2026-02-30"], ["productiveTime", "Night"]]) {
    const data = form(); data.set(key, value);
    assert.throws(() => inputs.normalizeConsumerInputs(data));
  }
});
test("consumer action ignores browser chain/owner IDs and redirects only after the run is saved", async () => {
  const events = [];
  const session = { user: { id: "real-user" }, supabase: {} };
  const action = load("../app/consumer-actions.ts", {
    "@/lib/auth": { requireUser: async () => session },
    "@/lib/consumer-workflows": { consumerWorkflowId: () => 7 },
    "@/lib/consumer-inputs": inputs,
    "@/lib/consumer-runs": {},
    "@/lib/run-study-chain": { runStudyChain: async (actualSession, id, normalized, consumer) => {
      assert.equal(actualSession, session); assert.equal(id, 7); assert.equal(consumer, true);
      assert.equal(normalized.user_id, undefined); events.push("saved"); return { id: 42 };
    } },
    "next/cache": { revalidatePath: path => events.push(path) },
    "next/navigation": { redirect: path => { events.push(path); redirect(path); } },
  });
  await assert.rejects(action.generateConsumerPlan({ error: null }, form()), /Redirect:\/plan\/42/);
  assert.deepEqual(events, ["saved", "/home", "/plans", "/admin", "/plan/42"]);
});
test("missing workflow configuration fails before provider work or persistence", async () => {
  let generated = false;
  const action = load("../app/consumer-actions.ts", {
    "@/lib/auth": { requireUser: async () => ({}) },
    "@/lib/consumer-workflows": { consumerWorkflowId: () => { throw new Error("Configure workflow"); } },
    "@/lib/consumer-inputs": inputs,
    "@/lib/consumer-runs": {},
    "@/lib/run-study-chain": { runStudyChain: async () => { generated = true; } },
    "next/cache": { revalidatePath() {} }, "next/navigation": { redirect },
  });
  assert.equal((await action.generateConsumerPlan({ error: null }, form())).error, "Configure workflow");
  assert.equal(generated, false);
});

test("regeneration checks ownership, reuses saved inputs, and opens only the new run", async () => {
  const session = { user: { id: "student" }, supabase: {} };
  const originalInputs = { ...inputs.normalizeConsumerInputs(form()), notes: "Saved notes verbatim", chainName: "Previous workflow" };
  const original = { id: 11, prompt_chain_id: 99, input_data: originalInputs };
  const events = [];
  let fail = false;
  const { regenerateConsumerPlan } = load("../app/consumer-actions.ts", {
    "@/lib/auth": { requireUser: async () => session },
    "@/lib/consumer-inputs": inputs,
    "@/lib/consumer-runs": { ownWorkspaceRun: async (supabase, userId, id) => {
      assert.equal(supabase, session.supabase);
      assert.equal(userId, session.user.id);
      return id === original.id ? original : null;
    } },
    "@/lib/consumer-workflows": { consumerWorkflowId: async () => { events.push("approved"); return 8; } },
    "@/lib/run-study-chain": { runStudyChain: async (actualSession, chainId, savedInput, consumer) => {
      assert.equal(actualSession, session);
      assert.equal(chainId, 8);
      assert.equal(savedInput, originalInputs);
      assert.equal(consumer, true);
      if (fail) throw new Error("Provider unavailable");
      events.push("saved new run");
      return { id: 42 };
    } },
    "next/cache": { revalidatePath: path => events.push(path) },
    "next/navigation": { redirect },
  });
  assert.match((await regenerateConsumerPlan(12)).error, /couldn’t find/);
  assert.deepEqual(events, []);

  fail = true;
  assert.match((await regenerateConsumerPlan(11)).error, /original plan is still saved/);
  assert.deepEqual(events.splice(0), ["approved"]);

  fail = false;
  await assert.rejects(regenerateConsumerPlan(11), /Redirect:\/plan\/42/);
  assert.deepEqual(events, ["approved", "saved new run", "/home", "/plans", "/admin"]);
});

test("feedback writes only for an owned run and confirms the insert or update before reporting success", async () => {
  const user = { id: "student" };
  const feedback = load("../lib/plan-feedback.ts");
  let owned = true;
  let inserted;
  let updated;
  const calls = [];
  const supabase = { from(table) {
    assert.equal(table, "study_plan_feedback");
    const query = {
      upsert(row, options) { calls.push(["upsert", row.run_id, row.user_id, row.rating, options.onConflict, options.ignoreDuplicates]); return query; },
      update(row) { calls.push(["update", row.rating]); return query; },
      eq(key, value) { calls.push([key, value]); return query; },
      select() { return query; },
      then(resolve, reject) { return Promise.resolve(inserted).then(resolve, reject); },
      single: async () => updated,
    };
    return query;
  } };
  const { savePlanRating } = load("../app/feedback-actions.ts", {
    "next/cache": { revalidatePath() {} },
    "@/lib/auth": { requireUser: async () => ({ supabase, user }) },
    "@/lib/consumer-runs": { ownWorkspaceRun: async (_supabase, userId, runId) => {
      assert.equal(userId, user.id);
      return owned ? { id: runId } : null;
    } },
    "@/lib/plan-feedback": feedback,
  });
  assert.equal(await savePlanRating(8, "forged"), "error");
  owned = false;
  assert.equal(await savePlanRating(8, "helpful"), "error");
  assert.equal(calls.length, 0);

  owned = true;
  inserted = { data: [{ rating: "helpful" }], error: null };
  assert.equal(await savePlanRating(8, "helpful"), "saved");
  assert.deepEqual(calls.pop(), ["upsert", 8, "student", "helpful", "run_id,user_id", true]);

  inserted = { data: [], error: null };
  updated = { data: { rating: "needs_improvement" }, error: null };
  assert.equal(await savePlanRating(8, "needs_improvement"), "updated");
  assert.deepEqual(calls.slice(-3), [["update", "needs_improvement"], ["run_id", 8], ["user_id", "student"]]);

  updated = { data: null, error: { code: "42501" } };
  assert.equal(await savePlanRating(8, "needs_improvement"), "error");
  inserted = { data: null, error: { code: "42P01" } };
  assert.equal(await savePlanRating(8, "helpful"), "error");
});

test("saved details open an editor with every consumer field prefilled and cancel restores the read view", () => {
  const initial = inputs.normalizeConsumerInputs(form());
  const initialFields = inputs.savedConsumerFields(initial);
  const roundTrip = new FormData();
  for (const [key, value] of Object.entries(initialFields)) roundTrip.set(key, value);
  assert.deepEqual(inputs.normalizeConsumerInputs(roundTrip), initial);
  assert.equal(inputs.savedConsumerFields({ notes: "Legacy exam material" }).topics, "Legacy exam material");

  let editing = false;
  const react = {
    useState: () => [editing, value => { editing = value; }],
    useRef: value => ({ current: value }),
    useEffect() {},
    useActionState: (_action, state) => [state, () => {}, false],
  };
  const fields = load("../components/consumer-study-fields.tsx", {
    react: { useId: () => "prefill" }, "react/jsx-runtime": jsxRuntime, "@/lib/consumer-inputs": inputs,
  }).default;
  const Details = load("../components/plan-study-details.tsx", {
    react, "react/jsx-runtime": jsxRuntime, "@/lib/consumer-inputs": inputs,
    "@/components/consumer-study-fields": { default: fields },
    "@/app/consumer-actions": { generateEditedConsumerPlan() {} },
  }).default;
  const render = () => Details({ runId: 8, input: initial, children: "Original details" });
  const editButton = render().props.children[1].props.children.props.children[1];
  assert.equal(editButton.props.children, "Edit details");
  editButton.props.onClick();
  const editor = render().props.children[1].props.children;
  const html = renderToStaticMarkup(createElement(editor.type, editor.props));
  for (const value of Object.values(initialFields)) assert.ok(html.includes(value), value);
  assert.match(html, /Save changes &amp; generate updated plan/);
  editor.props.onCancel();
  assert.match(renderToStaticMarkup(render()), /Original details/);
});

test("editing validates input, checks saved-run ownership, and inserts a separate run", async () => {
  const original = {
    id: 11, user_id: "owner", prompt_chain_id: 8, input_data: inputs.normalizeConsumerInputs(form()),
    output_data: { original: true }, created_at: "2026-11-19",
  };
  const originalSnapshot = JSON.stringify(original);
  const runs = [original];
  const session = { user: { id: "other-student" }, supabase: { from(table) {
    const filters = new Map();
    let inserted = null;
    const builder = {
      select: () => builder,
      eq(key, value) { filters.set(key, value); return builder; },
      order: () => builder,
      async maybeSingle() {
        assert.equal(table, "prompt_chain_runs");
        assert.equal(filters.get("prompt_chains.workspace"), "plan-my-study");
        return { data: runs.find(run => run.id === filters.get("id") && run.user_id === filters.get("user_id")) ?? null };
      },
      insert(values) { inserted = values; return builder; },
      async single() {
        if (table === "prompt_chains") return { data: { id: 8, name: "Midterm Study Plan" } };
        assert.equal(table, "prompt_chain_runs");
        const run = { id: 12, ...inserted };
        runs.push(run);
        return { data: run };
      },
      then(resolve, reject) {
        assert.equal(table, "prompt_chain_steps");
        return Promise.resolve({ data: [{ prompt_text: "Generate" }] }).then(resolve, reject);
      },
    };
    return builder;
  } } };
  const workspace = { WORKSPACE: "plan-my-study" };
  const shared = load("../lib/run-study-chain.ts", {
    "@/lib/workspace": workspace, "@/lib/study-plan": contracts,
    "@/lib/gemini": { executeStudyChain: async (_steps, studyInputs) => {
      assert.equal(studyInputs.examDates, "2026-11-27");
      assert.equal(studyInputs.notes, "Exam topics/material:\nCell division\n\nAdditional constraints:\nInclude breaks");
      return { updated: true };
    } },
  });
  const { generateEditedConsumerPlan } = load("../app/consumer-actions.ts", {
    "@/lib/auth": { requireUser: async () => session },
    "@/lib/consumer-inputs": inputs,
    "@/lib/consumer-runs": load("../lib/consumer-runs.ts", { "@/lib/workspace": workspace }),
    "@/lib/consumer-workflows": { consumerWorkflowId: async () => 8 },
    "@/lib/run-study-chain": shared, "next/cache": { revalidatePath() {} }, "next/navigation": { redirect },
  });
  const edited = form();
  edited.set("examDate", "2026-11-27");
  assert.match((await generateEditedConsumerPlan(11, { error: null }, edited)).error, /couldn’t find/);
  session.user.id = "owner";
  edited.set("examDate", "2026-11-31");
  assert.match((await generateEditedConsumerPlan(11, { error: null }, edited)).error, /valid exam date/);
  assert.equal(runs.length, 1);
  edited.set("examDate", "2026-11-27");
  await assert.rejects(generateEditedConsumerPlan(11, { error: null }, edited), /Redirect:\/plan\/12/);
  assert.equal(runs.length, 2);
  assert.equal(JSON.stringify(runs[0]), originalSnapshot);
  assert.equal(runs[1].user_id, "owner");
  assert.equal(runs[1].input_data.examDates, "2026-11-27");
  assert.equal(runs[1].output_data.updated, true);
});

test("plan lists scope history and favorites to the owner and fetch all pages before adding metadata", async () => {
  const calls = [];
  const runs = [
    { id: 3, course: "Biology", recommended_type: "balanced" },
    { id: 2, course: "History", recommended_type: "flexible" },
  ];
  const supabase = { from(table) {
    const call = { table, filters: [], orders: [] };
    calls.push(call);
    const query = {
      select(columns) { call.columns = columns; return query; },
      eq(key, value) { call.filters.push([key, value]); return query; },
      order(key, options) { call.orders.push([key, options.ascending]); return query; },
      range(offset) {
        const matching = call.columns.includes("study_plan_favorites!inner") ? [runs[1]] : runs;
        return { overrideTypes: async () => ({ data: matching.slice(offset, offset + 1) }) };
      },
      async in(_key, ids) {
        return { data: ids.includes(2) ? [{ run_id: 2, rating: "helpful" }] : [] };
      },
    };
    return query;
  } };
  const { listConsumerPlans } = load("../lib/consumer-plan-list.ts", {
    "@/lib/workspace": { WORKSPACE: "plan-my-study" },
    "@/lib/plan-feedback": load("../lib/plan-feedback.ts"),
  });
  const history = await listConsumerPlans(supabase, "owner", false);
  assert.deepEqual(Array.from(history.plans, plan => [plan.id, plan.rating, plan.favorite]), [[3, null, false], [2, "helpful", true]]);
  const favorites = await listConsumerPlans(supabase, "owner", true);
  assert.deepEqual(Array.from(favorites.plans, plan => plan.id), [2]);
  assert.ok(calls.every(call => call.filters.some(([key, value]) => key === "user_id" && value === "owner")));
  for (const call of calls.filter(call => call.table === "prompt_chain_runs")) {
    assert.deepEqual(call.orders, [["created_at", false], ["id", false]]);
    assert.ok(call.filters.some(([key, value]) => key === "prompt_chains.workspace" && value === "plan-my-study"));
    if (call.columns.includes("study_plan_favorites!inner")) {
      assert.ok(call.filters.some(([key, value]) => key === "study_plan_favorites.user_id" && value === "owner"));
    }
  }
});

test("favoriting and unfavoriting require run ownership and use the authenticated owner ID", async () => {
  const calls = [];
  const supabase = { from(table) {
    assert.equal(table, "study_plan_favorites");
    const query = {
      upsert(row, options) {
        calls.push([row.run_id, row.user_id, options.onConflict, options.ignoreDuplicates]);
        return Promise.resolve({});
      },
      delete() { calls.push("delete"); return query; },
      eq(key, value) { calls.push([key, value]); return query; },
    };
    return query;
  } };
  const { setPlanFavorite } = load("../app/favorite-actions.ts", {
    "next/cache": { revalidatePath() {} },
    "@/lib/auth": { requireUser: async () => ({ supabase, user: { id: "owner" } }) },
    "@/lib/consumer-runs": { ownWorkspaceRun: async (_supabase, userId, id) => {
      assert.equal(userId, "owner");
      return id === 8 ? { id } : null;
    } },
  });
  assert.equal(await setPlanFavorite(9, true), false);
  assert.deepEqual(calls, []);
  assert.equal(await setPlanFavorite(8, true), true);
  assert.equal(await setPlanFavorite(8, false), true);
  assert.deepEqual(calls, [[8, "owner", "run_id,user_id", true], "delete", ["run_id", 8], ["user_id", "owner"]]);
});

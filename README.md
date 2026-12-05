# PlanMyStudy

A student-facing study planner and a protected Superadmin prompt-chain studio built with Next.js, TypeScript, and Supabase. The dashboard supports prompt-chain and step CRUD, ordered steps, Gemini study-plan generation, saved run history, and Light/Dark/System themes.

## Local setup

Keep these values in `.env.local` (never commit credentials):

```dotenv
NEXT_PUBLIC_SUPABASE_URL=your_supabase_url
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your_publishable_key
GEMINI_API_KEY=your_key_here
# Optional; defaults to gemini-3.1-flash-lite:
GEMINI_MODEL=gemini-3.1-flash-lite
```

Replace `your_key_here` with your Gemini API key, then start with `npm run dev`. Restart the dev server after changing the key. Google OAuth and the existing callback must be configured for your local origin. Sign in with a user whose `profiles.is_superadmin` is true.

Gemini calls run exclusively on the server. Do not add a `NEXT_PUBLIC_` prefix to its key. The integration uses Gemini's REST GenerateContent API and structured JSON output without adding a provider SDK. See [Google's structured output documentation](https://ai.google.dev/gemini-api/docs/structured-output).

## Run a study-planning chain

1. Select a chain in Prompt Chains. If the workspace is empty, use **Create study-planner starters**.
2. Add at least one step, then choose **Run Chain**.
3. Enter courses, exam dates (including years), hardest subjects, available study windows, productive time, and optional constraints.
4. Submit and keep the modal open while generation runs. The server verifies the signed-in superadmin and the chain's `workspace = "plan-my-study"` membership.
5. Steps are loaded in `step_order`, with `id` as a tie-breaker. Every Gemini call receives the original inputs, its own prompt, and the immediately preceding step's result (none for step 1).
6. The final step requests JSON for three study plans and a recommendation. A runtime validator rejects missing plans, empty schedules, and incomplete results before any save.
7. Successful runs are inserted into `prompt_chain_runs` with the authenticated user's ID. `input_data` includes a chain-name snapshot; `output_data` stores the structured plans. The database supplies `created_at`.
8. The app switches to **Generated Runs** and opens the saved output immediately, with a success message. **Output / Run Details** show the plans and original inputs; **Back to all runs** returns to history. The selected chain links to its latest plan and lists its history in the Runs tab. Dashboard stays an overview with counts, quick actions, and recent runs; the full editor appears only in Prompt Chains.

Runs remain read-only. Provider failures and incomplete results do not insert a run. If saving fails after generation, the UI reports that failure; retrying makes fresh provider calls. If a connection is interrupted, check history before retrying.

Inputs are limited to 6,000 characters per field. Chains support up to 20 steps with a four-minute total provider timeout. The admin and consumer generation pages request a five-minute server duration; deployed hosting must permit that duration. No additional migration is required beyond the already provisioned workspace column, run table, grants, and superadmin RLS policies.

## Checks

```sh
node --test tests/*.test.mjs
npm run lint
./node_modules/.bin/tsc --noEmit
npm run build
```

The automated tests use explicit fixtures and mocks; application generation always calls Gemini. They cover workspace isolation, input/output validation, sequential context handoff, authorization, save ownership, and provider/persistence failures. When an execution sandbox blocks Turbopack's local worker port, `npm run build -- --webpack` provides a production-build alternative.


## Consumer Phase 1

Routes:
- `/`: validates the session, then sends students to `/home` and Superadmins to `/admin`; signed-out visitors go to `/login`.
- `/admin`: existing Studio, still protected by `profiles.is_superadmin` and Superadmin Server Actions. Chain selection is `/admin?chain=<id>`.
- `/home`: authenticated student's three most recent PlanMyStudy plans.
- `/plans`: all of the signed-in student's visible PlanMyStudy runs, newest first.
- `/favorites`: the signed-in student's starred runs.
- `/create`: exam details and generation using one approved existing chain.
- `/plan/[id]`: authenticated owner's saved PlanMyStudy run. Superadmins also get owner-only access here; their full workspace history remains in the Studio.
- `/login` and `/auth/callback`: existing Google OAuth flow; the callback defaults to `/` for role routing.

### Approved workflow

The server looks for exactly one chain named `Midterm Study Plan` in the `plan-my-study` workspace. If there are duplicate names, set the server-only `PLANMYSTUDY_CONSUMER_CHAIN_ID` to the numeric ID of the existing approved chain. The action checks the workspace and name even when an ID is configured. The student form never supplies a chain ID.

The form sends the exam name/date, availability, hardest topics, and productive time through the existing study-input contract. Exam topics and optional constraints go in `notes`. Both actions use the shared `runStudyChain()` orchestration and existing Gemini engine. Consumer runs use the existing `prompt_chain_runs` table and add `input_data.experience = 'consumer'`. Recent plans and direct plan links are scoped to the signed-in owner and workspace.

### Diagnose student workflow access

In the Supabase Dashboard for the project configured in the app, open **SQL Editor → New query**. First check the exact chain name, workspace, populated steps, and applicable policies with these read-only queries:

```sql
select c.id, c.name, c.workspace, count(s.id) as step_count
from public.prompt_chains c
left join public.prompt_chain_steps s on s.prompt_chain_id = c.id
where c.workspace = 'plan-my-study' and c.name = 'Midterm Study Plan'
group by c.id, c.name, c.workspace
order by c.id;

select tablename, rowsecurity
from pg_tables
where schemaname = 'public'
  and tablename in ('prompt_chains', 'prompt_chain_steps', 'prompt_chain_runs');

select tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'public'
  and tablename in ('prompt_chains', 'prompt_chain_steps', 'prompt_chain_runs')
order by tablename, cmd, policyname;

select
  has_table_privilege('authenticated', 'public.prompt_chains', 'SELECT') as chain_select,
  has_table_privilege('authenticated', 'public.prompt_chain_steps', 'SELECT') as step_select,
  has_table_privilege('authenticated', 'public.prompt_chain_runs', 'SELECT') as run_select,
  has_table_privilege('authenticated', 'public.prompt_chain_runs', 'INSERT') as run_insert;
```

You can also find the ID in **Studio → Prompt Chains → Midterm Study Plan → Details → Chain ID**. Confirm its **Steps** tab is populated. Pin that ID in `.env.local` with `PLANMYSTUDY_CONSUMER_CHAIN_ID=<the numeric ID>` and restart the dev server, or set it in the deployment environment and redeploy. The pin is optional for a unique visible match, and cannot grant database access.

To compare the administrator view with the student's view, copy the normal student's UUID from **Authentication → Users** and replace `STUDENT_UUID` below. This transaction reads rows with the student's role and identity, without calling Gemini or creating a run.

```sql
begin;
set local role authenticated;
set local request.jwt.claim.sub = 'STUDENT_UUID';
set local request.jwt.claims = '{"sub":"STUDENT_UUID","role":"authenticated"}';

select auth.uid() as simulated_student;
select id from public.prompt_chains
where workspace = 'plan-my-study' and name = 'Midterm Study Plan';
select id, prompt_chain_id, step_order
from public.prompt_chain_steps
where prompt_chain_id = cast('APPROVED_CHAIN_ID' as bigint)
order by step_order, id;
rollback;
```

Replace `APPROVED_CHAIN_ID` with the verified numeric ID in every occurrence. If an administrator sees the chain or steps and this test returns zero rows for those same records, check RLS. A permission-denied error calls for checking grants and policy dependencies. Compare existing policy definitions before adding access. The Superadmin and student use the same session-scoped client, but existing policies can permit different rows.

### Add missing student permissions in Supabase

Run the following in the same **SQL Editor**, only after confirming that these three tables have RLS enabled and that the existing policies do not already grant the necessary student access. Replace every `APPROVED_CHAIN_ID` with the verified numeric ID. The transaction aborts if RLS is off or that ID has no populated matching workflow. Existing Superadmin policies stay in place. Existing permissive policies continue to grant their own access and existing restrictive policies can still block this access, so review those first. This approach permits authenticated accounts to read the approved chain's prompt text through the Supabase Data API. Use it only for prompts that can be disclosed to students.

```sql
begin;

do $$
begin
  if (select count(*) from pg_tables
      where schemaname = 'public' and rowsecurity
        and tablename in ('prompt_chains', 'prompt_chain_steps', 'prompt_chain_runs')) <> 3 then
    raise exception 'Review and enable RLS on all three tables before granting student access';
  end if;

  if not exists (
    select 1 from public.prompt_chains c
    join public.prompt_chain_steps s on s.prompt_chain_id = c.id
    where c.id = cast('APPROVED_CHAIN_ID' as bigint)
      and c.workspace = 'plan-my-study' and c.name = 'Midterm Study Plan'
  ) then
    raise exception 'The approved Midterm Study Plan ID must identify a populated chain';
  end if;
end $$;

grant select on public.prompt_chains, public.prompt_chain_steps to authenticated;
grant select, insert on public.prompt_chain_runs to authenticated;

do $$
declare
  run_id_sequence regclass := pg_get_serial_sequence('public.prompt_chain_runs', 'id')::regclass;
begin
  if run_id_sequence is not null
    and not has_sequence_privilege('authenticated', run_id_sequence, 'USAGE')
    and not has_sequence_privilege('authenticated', run_id_sequence, 'UPDATE') then
    execute format('grant usage on sequence %s to authenticated', run_id_sequence);
  end if;
end $$;

create policy planmystudy_consumer_chain_read
on public.prompt_chains for select to authenticated
using (
  id = cast('APPROVED_CHAIN_ID' as bigint)
  and workspace = 'plan-my-study' and name = 'Midterm Study Plan'
);

create policy planmystudy_consumer_steps_read
on public.prompt_chain_steps for select to authenticated
using (exists (
  select 1 from public.prompt_chains c
  where c.id = prompt_chain_steps.prompt_chain_id and c.id = cast('APPROVED_CHAIN_ID' as bigint)
    and c.workspace = 'plan-my-study' and c.name = 'Midterm Study Plan'
));

create policy planmystudy_consumer_own_runs_read
on public.prompt_chain_runs for select to authenticated
using (
  user_id = (select auth.uid())
  and exists (
    select 1 from public.prompt_chains c
    where c.id = prompt_chain_runs.prompt_chain_id and c.id = cast('APPROVED_CHAIN_ID' as bigint)
      and c.workspace = 'plan-my-study' and c.name = 'Midterm Study Plan'
  )
);

create policy planmystudy_consumer_own_runs_insert
on public.prompt_chain_runs for insert to authenticated
with check (
  user_id = (select auth.uid())
  and exists (
    select 1 from public.prompt_chains c
    where c.id = prompt_chain_runs.prompt_chain_id and c.id = cast('APPROVED_CHAIN_ID' as bigint)
      and c.workspace = 'plan-my-study' and c.name = 'Midterm Study Plan'
  )
);

commit;
```

The save uses `INSERT … RETURNING`, so the inserted row must also pass the SELECT policy. The read policy also lets the owner reopen the plan. Re-run the student read probe, then generate once from `/create` while signed in as that student and confirm the result also opens from `/home`. No live schema or policy changes were applied from this repository.

### Deployment and feedback setup

On Vercel, add `GEMINI_API_KEY` as a server environment variable in **Settings → Environment Variables** for Production and any Preview environments that need generation. Redeploy after adding or changing the key. The app can build without it, but study-plan generation requires it at runtime.

Keep existing Supabase URL/public key, server-only `GEMINI_API_KEY`, and optional `GEMINI_MODEL`. Configure production Google/Supabase OAuth origins and callbacks. `/create` and `/admin` request `maxDuration = 300`; the existing provider timeout remains 240 seconds. Verify the host allows the requested duration. There is no background job or resumable generation; after an interrupted connection, inspect recent plans before retrying to avoid a duplicate paid generation. Existing session-refresh behavior is unchanged and should be smoke-tested for expired sessions.

To enable Helpful / Needs improvement persistence, run [`supabase/study-plan-feedback.sql`](supabase/study-plan-feedback.sql) once in **Supabase Dashboard → SQL Editor → New query**. No feedback table is defined elsewhere in this repository. The script reads the actual `public.prompt_chain_runs.id` type from PostgreSQL, references `auth.users(id)`, and assumes the existing run ID is a primary or unique key and that authenticated users can read their own runs. If the table already exists in the live project, inspect that schema before applying the script. Until setup, the plan still loads and feedback reports an error. After setup, verify by voting, changing the vote, and refreshing the plan as a normal student.

To enable favorites, run [`supabase/study-plan-favorites.sql`](supabase/study-plan-favorites.sql) once in **Supabase Dashboard → SQL Editor → New query**. It derives the live run ID type and adds an owner-only table for reading, adding, and removing stars. It assumes the existing run ID is a primary or unique key and students can read their own runs. Plan history remains usable before this setup, with a notice if favorite or rating metadata is unavailable.

Validation uses `node --test tests/*.test.mjs`, `npm run lint`, `next typegen` followed by `tsc --noEmit`, and a production build. Unit/regression tests use mocks; live OAuth, Gemini, database policies, and browser interactions still require authenticated deployment verification. Existing Next.js experimental configuration (`agentFeedback`, Cache Components, partial prefetching) remains unchanged.

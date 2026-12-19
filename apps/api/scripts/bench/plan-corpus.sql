-- Plan generation bench corpus (ADR-201). Read-only. Anonymised: athletes become A1, A2…,
-- no names, labels, notes or free text leave the database — only dates, sports, loads and
-- the Gate's own codes. Output: one JSON document for `bench-plan-engine.ts`.
-- Run: psql "$DATABASE_URL" -At -f apps/api/scripts/bench/plan-corpus.sql > corpus.json
with ids as (
  select id, 'A' || dense_rank() over (order by id) as anon from "AthleteProfile"
)
select json_build_object(
  'exportedAt', now(),
  'athletes', (
    select json_agg(json_build_object(
      'id', ids.anon,
      'practicedSports', p."practicedSports",
      'trainingAvailability', p."trainingAvailability",
      'hasThresholds', coalesce(p."ftpW", p.lthr, p."maxHr", p."runThresholdPaceSecPerKm") is not null,
      'locale', p.locale))
    from "AthleteProfile" p join ids on ids.id = p.id),
  'stress', (
    select json_agg(json_build_object('a', ids.anon, 'd', d, 'l', l))
    from (select "athleteId", "date"::date d, round(sum(load))::int l
          from "Activity" where load is not null group by 1, 2) s
    join ids on ids.id = s."athleteId"),
  'planned', (
    select json_agg(json_build_object('a', ids.anon, 'd', ps."date"::date, 't', ps.type,
      'i', ps.intensity, 'c', ps.completed, 'l', ps.load, 'm', ps."durationMin"))
    from "PlannedSession" ps join ids on ids.id = ps."athleteId"),
  'travel', (
    select json_agg(json_build_object('a', ids.anon, 's', t."startDate", 'e', t."endDate",
      'c', t."trainingConstraint", 'd', t."allowedDisciplines"))
    from "AthleteTravelContext" t join ids on ids.id = t."athleteId"),
  'planWeeks', (
    select json_agg(json_build_object('a', ids.anon, 'w', w."weekStart", 'p', w.phase, 't', w."targetLoad"))
    from "PlanWeek" w join "TrainingPlan" tp on tp.id = w."planId" and tp.status = 'ACTIVE'
    join ids on ids.id = tp."athleteId"),
  'snapshots', (
    select json_agg(json_build_object(
      'a', ids.anon, 'd', r."trainingDayId",
      'decision', case when r.payload->'decision' is null or r.payload->'decision' = 'null'::jsonb then null
        else jsonb_build_object(
          'confidence', r.payload->'decision'->'confidence',
          'confidenceTier', r.payload->'decision'->'confidenceTier',
          'overallVerdict', r.payload->'decision'->'overallVerdict',
          'limitingFactor', jsonb_build_object('domain', r.payload->'decision'->'limitingFactor'->'domain')) end,
      'physicalHealth', case when r.payload->'physicalHealth' is null or r.payload->'physicalHealth' = 'null'::jsonb then null
        else jsonb_build_object(
          'aggregateTrainingCapacity', r.payload->'physicalHealth'->'aggregateTrainingCapacity',
          'primaryLimitingConditionId', r.payload->'physicalHealth'->'primaryLimitingConditionId',
          'trainingBlockedByCondition', r.payload->'physicalHealth'->'trainingBlockedByCondition',
          'conditions', (select coalesce(jsonb_agg(jsonb_build_object(
                           'conditionId', c->'conditionId', 'bodyRegion', c->'bodyRegion', 'side', c->'side',
                           'type', c->'type', 'status', c->'status', 'severity', c->'severity',
                           'affectsTraining', c->'affectsTraining', 'functionalCapacity', c->'functionalCapacity')), '[]'::jsonb)
                         from jsonb_array_elements(r.payload->'physicalHealth'->'conditions') c)) end,
      'capacity', r.payload->'fatigue'->'trainingCapacity'))
    -- The last reading of each week: what a Monday generation would have read is the day before.
    from (select distinct on ("athleteId", date_trunc('week', "trainingDayId"::date)) *
          from "AthleteSnapshotRecord"
          order by "athleteId", date_trunc('week', "trainingDayId"::date), "trainingDayId" desc) r
    join ids on ids.id = r."athleteId"),
  'runs', (
    select json_agg(run) from (
      select json_build_object(
        'a', ids.anon,
        'at', date_trunc('minute', min(cd."createdAt")),
        'sessions', json_agg(json_build_object(
          'date', cd.proposal->>'date', 'type', cd.proposal->>'type',
          'intensity', cd.proposal->>'intensity', 'durationMin', (cd.proposal->>'durationMin')::numeric,
          'load', (cd.proposal->>'load')::numeric, 'status', cd."gateResult"->>'status',
          'rules', (select json_agg(f->>'ruleCode') from jsonb_array_elements(cd."gateResult"->'findings') f))
          order by cd.proposal->>'date'),
        'usage', (select json_build_object('in', u."inputTokens", 'out', u."outputTokens", 'cache', u."cacheReadTokens", 'model', u.model)
                  from "AiUsageEvent" u
                  where u."athleteId" = cd."athleteId" and u.feature in ('coach', 'autoplan')
                    and u."outputTokens" > 1000
                    and u."createdAt" between min(cd."createdAt") - interval '3 minutes' and min(cd."createdAt") + interval '1 minute'
                  order by u."createdAt" desc limit 1)) run
      from "CoachingDecision" cd join ids on ids.id = cd."athleteId"
      where cd.source = 'PLAN_GENERATOR'
      group by ids.anon, cd."athleteId", date_trunc('minute', cd."createdAt")) r)
);

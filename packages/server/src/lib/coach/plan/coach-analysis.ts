import type { RoutineStatus } from '@prisma/client';
import { currentLocale, inAnswerLanguage } from '@sharpit/server/lib/locale/locale-context';
import { generateText, Output } from 'ai';
import { isSet } from '@sharpit/shared/value';
import { isStravaOnly } from '@sharpit/server/lib/activity/list/activity-dedup';
import {
  COACH_MODEL,
  coachAnalysisGatewayOptions,
  isCoachConfigured,
} from '@sharpit/server/lib/ai';
import { isProAthlete } from '@sharpit/server/lib/access/is-pro-athlete';
import { recordAiUsage } from '@sharpit/server/lib/ai/usage';
import { athleteHasAiProcessingConsent } from '@sharpit/server/lib/privacy/consent-store';
import {
  describeBikeWorkBlocks,
  parsePrescriptionTargets,
  summarizeBikeWorkBlocks,
  type BikeWorkSummary,
} from '@sharpit/server/lib/coach/plan/bike-work-blocks';
import {
  categoryLabels,
  sideLabels,
  statusLabels,
} from '@sharpit/app/lib/physical-health/physical';
import {
  getActivePhysicalNotes,
  getAthleteProfile,
  getBrickEvaluation,
  getBrickSessions,
  getPlannedSessionById,
} from '@sharpit/server/lib/queries';
import { describeBrickEvaluation } from '@sharpit/server/lib/coach/plan/brick-evaluation-prompt';
import { intensityLabels } from '@sharpit/app/lib/planned-session/sessions';
import {
  computeSessionCompliance,
  computeStrengthReading,
  type ComputedOrigin,
} from '@sharpit/server/lib/planned-session/computed-compliance';
import {
  describeRunWork,
  runWorkTarget,
  summarizeRunWork,
  type RunWorkSummary,
} from '@sharpit/server/lib/coach/plan/run-work-blocks';
import { applyRunPaceGuard } from '@sharpit/server/lib/coach/plan/run-pace-guard';
import {
  athleteThresholds,
  buildPlannedSessionSteps,
  type PlannedSessionStep,
} from '@sharpit/server/lib/planned-session/session-steps';
import type { AthleteThresholds } from '@sharpit/app/lib/planned-session/endurance/endurance-targets';
import { formatStepGuide } from '@sharpit/app/lib/planned-session/endurance/endurance-guide';
import { effectiveEndurancePrescription } from '@sharpit/app/lib/planned-session/endurance/endurance-session';
import { resolveZone2PaceSecPerKm } from '@sharpit/app/lib/training/reference-paces';
import {
  applyStrengthScoringGuards,
  computeStrengthCompliance,
  formatStrengthCompliance,
  type ComparableStrengthSet,
  type StrengthCompliance,
} from '@sharpit/server/lib/planned-session/strength/strength-compliance';
import { parseStrengthPrescription } from '@sharpit/app/lib/planned-session/strength/strength-prescription';
import { prisma } from '@sharpit/db/client';
import {
  brickAnalysisSchema,
  sessionAnalysisSchema,
  type BrickAnalysis,
  type SessionAnalysis,
} from '@sharpit/app/lib/validators/coach';
import {
  COACH_COPY_STYLE_RULE,
  sanitizeCoachCopy,
} from '@sharpit/app/lib/coach/sanitize-coach-copy';

/** Prefer local notes when long enough — skip Strava round-trip. */

const TYPE_FR: Record<string, string> = {
  RUN: 'Course',
  BIKE: 'Vélo',
  SWIM: 'Natation',
  STRENGTH: 'Renfo',
};

function fmtPace(secPerKm?: number | null): string | null {
  if (secPerKm === undefined || secPerKm === null || secPerKm <= 0) {
    return null;
  }
  const m = Math.floor(secPerKm / 60);
  const s = Math.round(secPerKm % 60);
  return `${m}:${s.toString().padStart(2, '0')}/km`;
}

type PlannedWithActivity = NonNullable<Awaited<ReturnType<typeof getPlannedSessionById>>>;
type LinkedActivity = NonNullable<PlannedWithActivity['activity']>;

/** Volume line for one prescribed / realized movement. */
function formatStrengthSetLine(set: ComparableStrengthSet & { weightKg?: number | null }): string {
  const volume =
    isSet(set.durationSec) && set.durationSec > 0 && set.reps <= 0
      ? `${set.sets}×${set.durationSec}s`
      : `${set.sets}×${set.reps}`;
  const weight = isSet(set.weightKg) && set.weightKg > 0 ? ` @ ${set.weightKg} kg` : '';
  return `- ${set.exercise} ${volume}${weight}`;
}

function appendPlannedStrengthLines(bits: string[], p: PlannedWithActivity): void {
  const prescription = parseStrengthPrescription(p.strengthPrescription);
  if (!prescription) {
    return;
  }
  bits.push('Exercices prescrits :');
  bits.push(
    ...prescription.sets
      .slice()
      .sort((a, b) => a.order - b.order)
      .map(formatStrengthSetLine),
  );
}

function appendPlannedBikeTargetLines(
  bits: string[],
  p: PlannedWithActivity,
  ftpW: number | null | undefined,
): void {
  if (ftpW === undefined || ftpW === null || ftpW <= 0 || p.type !== 'BIKE') {
    return;
  }
  const parsed = parsePrescriptionTargets(p.description);
  if (isSet(parsed.ftpPct)) {
    const targetW = Math.round((parsed.ftpPct / 100) * ftpW);
    bits.push(
      `Cible puissance (dérivée de la consigne) : ${parsed.ftpPct}% FTP = ${targetW} W (FTP ${ftpW} W)`,
    );
  }
  if (isSet(parsed.plannedWorkMin)) {
    bits.push(
      `Volume de travail suggéré par la consigne (lecture texte) : ~${parsed.plannedWorkMin} min`,
    );
  }
}

const ROUTINE_STATUS_FR: Record<RoutineStatus, string> = {
  DONE: 'fait',
  SHORTENED: 'raccourci',
  SKIPPED: 'sauté',
};

/** ADR-115: the declared warm-up lets the analysis tie a missed first block to it. */
function warmupStatusLine(status: RoutineStatus | null): string | null {
  return status
    ? `Échauffement articulaire déclaré : ${ROUTINE_STATUS_FR[status]} — si le premier bloc intense est manqué, dis-le en lien avec l'échauffement.`
    : null;
}

function plannedEnduranceHeaderBits(p: PlannedWithActivity): string[] {
  return [
    p.intensity ? `Intensité prévue : ${intensityLabels[p.intensity]}` : null,
    isSet(p.durationMin) ? `Durée prévue : ${p.durationMin} min` : null,
    isSet(p.load) ? `Charge prévue : ${Math.round(p.load)} TSS` : null,
    warmupStatusLine(p.warmupStatus),
  ].filter(Boolean) as string[];
}

function plannedHeaderBits(p: PlannedWithActivity): string[] {
  const isStrength = p.type === 'STRENGTH';
  return [
    `Sport : ${TYPE_FR[p.type] ?? p.type}`,
    p.brickGroupId
      ? `Jambe d'un BRICK (enchaînement multisport) — tiens compte de la fatigue/transition (ex. course en sortie de vélo).`
      : null,
    ...(isStrength ? [] : plannedEnduranceHeaderBits(p)),
    p.title ? `Titre : ${p.title}` : null,
    p.description ? `Consigne : ${p.description}` : null,
  ].filter(Boolean) as string[];
}

/** One prescribed step, its role kept, so the analysis can tell the work from its edges. */
export function formatPlannedStepLine(step: PlannedSessionStep): string {
  const repeat = step.repeat > 1 ? ` (×${step.repeat})` : '';
  const role = step.kind === 'interval' ? 'TRAVAIL' : 'bord';
  const guide = step.guideFeel
    ? formatStepGuide({ ceiling: step.guideCeiling ?? null, feel: step.guideFeel })
    : null;
  const aim = step.target ? `cible ${step.target}` : guide;
  return `- [${role}] ${step.label} ${step.detail ?? ''}${repeat}${aim ? ` · ${aim}` : ''}`;
}

/** ADR-191: the structure the score is read against — work with its target, edges with their guide. */
function appendPlannedEnduranceSteps(
  bits: string[],
  p: PlannedWithActivity,
  thresholds: AthleteThresholds | undefined,
): void {
  if (!thresholds || p.type === 'STRENGTH') {
    return;
  }
  const { steps } = buildPlannedSessionSteps(p, thresholds);
  if (steps.length > 0) {
    bits.push('Étapes prévues :', ...steps.map(formatPlannedStepLine));
  }
}

/** The timed cool-down the plan holds, in seconds; 0 when it has none or it runs to the lap button. */
function plannedCooldownSec(p: PlannedWithActivity, thresholds: AthleteThresholds): number {
  return buildPlannedSessionSteps(p, thresholds)
    .steps.filter((step) => step.kind === 'cooldown')
    .reduce((sum, step) => sum + (step.seconds ?? 0) * step.repeat, 0);
}

function describePlanned(
  p: PlannedWithActivity,
  opts?: { ftpW?: number | null; thresholds?: AthleteThresholds },
): string {
  const bits = plannedHeaderBits(p);
  if (p.type === 'STRENGTH') {
    appendPlannedStrengthLines(bits, p);
  }
  appendPlannedEnduranceSteps(bits, p, opts?.thresholds);
  appendPlannedBikeTargetLines(bits, p, opts?.ftpW);
  return bits.join('\n');
}

function appendRunMetricLines(bits: string[], r: NonNullable<LinkedActivity['runMetrics']>): void {
  if (r.distanceM) {
    bits.push(`Distance : ${(r.distanceM / 1000).toFixed(2)} km`);
  }
  const pace = fmtPace(r.paceSecPerKm);
  if (pace) {
    bits.push(`Allure moyenne (séance entière, échauffement et retour au calme compris) : ${pace}`);
  }
  if (r.avgHr) {
    bits.push(`FC moyenne : ${r.avgHr} bpm`);
  }
  if (r.avgPower) {
    bits.push(`Puissance moyenne : ${Math.round(r.avgPower)} W`);
  }
  if (r.elevationM) {
    bits.push(`D+ : ${Math.round(r.elevationM)} m`);
  }
}

function appendBikePowerLines(bits: string[], b: NonNullable<LinkedActivity['bikeMetrics']>): void {
  if (b.avgPower) {
    bits.push(`Puissance moyenne (séance entière) : ${Math.round(b.avgPower)} W`);
  }
  if (b.normalizedPower) {
    bits.push(`NP (séance entière) : ${Math.round(b.normalizedPower)} W`);
  }
}

function appendBikeIntensityLine(
  bits: string[],
  b: NonNullable<LinkedActivity['bikeMetrics']>,
  ftpW: number | null | undefined,
): void {
  const intensityFactor =
    b.intensityFactor ??
    (isSet(b.normalizedPower) && isSet(ftpW) && ftpW > 0 ? b.normalizedPower / ftpW : null);
  if (isSet(intensityFactor)) {
    bits.push(`IF (séance entière) : ${intensityFactor.toFixed(2)}`);
  }
}

function appendBikeMetricLines(
  bits: string[],
  b: NonNullable<LinkedActivity['bikeMetrics']>,
  ftpW: number | null | undefined,
): void {
  appendBikePowerLines(bits, b);
  appendBikeIntensityLine(bits, b, ftpW);
  if (b.tss) {
    bits.push(`TSS : ${Math.round(b.tss)}`);
  }
  if (b.elevationM) {
    bits.push(`D+ : ${Math.round(b.elevationM)} m`);
  }
  bits.push(
    'Note : avg/NP/IF ci-dessus couvrent toute la séance (échauffement + travail + récup) — ne pas les confondre avec l’intensité des blocs de travail.',
  );
}

function appendSwimMetricLines(
  bits: string[],
  s: NonNullable<LinkedActivity['swimMetrics']>,
): void {
  if (s.distanceM) {
    bits.push(`Distance : ${s.distanceM} m`);
  }
  if (s.avgPaceSecPer100m) {
    const m = Math.floor(s.avgPaceSecPer100m / 60);
    const sec = Math.round(s.avgPaceSecPer100m % 60);
    bits.push(`Allure : ${m}:${sec.toString().padStart(2, '0')}/100m`);
  }
}

function actualEnduranceHeaderBits(a: LinkedActivity): string[] {
  return [
    isSet(a.duration) ? `Durée : ${Math.round(a.duration / 60)} min` : null,
    isSet(a.load) ? `Charge : ${Math.round(a.load)} TSS` : null,
  ].filter(Boolean) as string[];
}

function actualHeaderBits(a: LinkedActivity): string[] {
  const isStrength = a.type === 'STRENGTH';
  return [
    `Sport : ${TYPE_FR[a.type] ?? a.type}`,
    ...(isStrength ? [] : actualEnduranceHeaderBits(a)),
    isSet(a.rpe) ? `RPE ressenti : ${a.rpe}/10` : null,
    a.feeling ? `Ressenti : ${a.feeling}` : null,
    a.notes ? `Notes : ${a.notes}` : null,
  ].filter(Boolean) as string[];
}

function appendActualSportMetrics(
  bits: string[],
  a: LinkedActivity,
  ftpW: number | null | undefined,
): void {
  if (a.runMetrics) {
    appendRunMetricLines(bits, a.runMetrics);
  }
  if (a.bikeMetrics) {
    appendBikeMetricLines(bits, a.bikeMetrics, ftpW);
  }
  if (a.swimMetrics) {
    appendSwimMetricLines(bits, a.swimMetrics);
  }
}

function describeActual(
  a: LinkedActivity,
  description?: string | null,
  opts?: {
    ftpW?: number | null;
    workSummary?: BikeWorkSummary | null;
    runWork?: RunWorkSummary | null;
  },
): string {
  const bits = actualHeaderBits(a);

  if (a.type === 'STRENGTH' && a.strengthSets.length > 0) {
    bits.push('Exercices réalisés :');
    bits.push(...a.strengthSets.map(formatStrengthSetLine));
  }

  const desc = description?.trim();
  if (desc) {
    bits.push(`Description (athlète) : ${desc}`);
  }

  appendActualSportMetrics(bits, a, opts?.ftpW);

  if (opts?.workSummary) {
    bits.push('');
    bits.push('## Blocs de travail (stream puissance)');
    bits.push(describeBikeWorkBlocks(opts.workSummary));
  }
  if (opts?.runWork) {
    bits.push('');
    bits.push('## Bloc de travail (stream allure)');
    bits.push(describeRunWork(opts.runWork));
  }

  return bits.join('\n');
}

type ActivePhysicalNote = Awaited<ReturnType<typeof getActivePhysicalNotes>>[number];

const REASSESSMENT_CATEGORIES = new Set<ActivePhysicalNote['category']>(['PAIN', 'INJURY']);

function painInjuryNotes(notes: ActivePhysicalNote[]): ActivePhysicalNote[] {
  return notes.filter((n) => REASSESSMENT_CATEGORIES.has(n.category));
}

function describePhysicalNotes(notes: ActivePhysicalNote[]): string {
  const relevant = painInjuryNotes(notes);
  if (relevant.length === 0) {
    return 'Aucune douleur / blessure active — ne propose aucune réévaluation (ignore posture, mobilité et autres suivis généraux).';
  }
  return relevant
    .map((n) => {
      const bits = [
        `id=${n.id}`,
        `${categoryLabels[n.category]} : ${n.title}`,
        n.bodyPart
          ? `zone ${n.bodyPart}${n.side && n.side !== 'NA' ? ` (${sideLabels[n.side]})` : ''}`
          : null,
        isSet(n.severity) ? `sévérité actuelle ${n.severity}/10` : null,
        `statut ${statusLabels[n.status]}`,
      ].filter(Boolean);
      return `- ${bits.join(' · ')}`;
    })
    .join('\n');
}

const ANALYSIS_SYSTEM = `Tu es un entraîneur expert en endurance. On te donne une séance PRÉVUE et la séance RÉELLEMENT réalisée (données objectives Strava/Garmin + éventuelle description libre de l'athlète).

Compare-les et produis une analyse exploitable :
- complianceScore : 0-100 (100 = exécution parfaite de la consigne).
- verdict : conforme / plus dur / plus facile / plus court / plus long / différent.
- Remarques pertinentes et factuelles (intensité, durée, allure/puissance, dérive cardiaque, exécution des intervalles). Appuie-toi sur les chiffres.
- strengths : 1 à 3 points forts concrets de la réalisation.
- improvements : 1 à 3 axes d'amélioration actionnables (pas de moralisme).
- scoreTags : 1 à 3 tags parmi PACING, INTENSITY, VOLUME, EXECUTION, RECOVERY, TECHNIQUE, FUELING, CONSISTENCY.
- Une recommandation concrète à retenir.

RÈGLES D'ÉVALUATION IMPORTANTES :
- Le contenu RÉELLEMENT effectué prime sur les seules métriques. Lis attentivement la "Description (athlète)" et les "Notes" : si l'athlète y indique avoir fait tout le travail prévu, considère la séance comme conforme même si la durée enregistrée diffère.
- Pour la MUSCULATION / le renforcement : la vitesse d'exécution n'est pas un paramètre prescriptible (repos variables, montre lancée/arrêtée à des moments variables). Durée et TSS ne te sont donc PAS fournis pour ces séances : juge UNIQUEMENT le contenu (exercices, séries, répétitions, charges) et les notes de l'athlète. N'invente aucune durée, ne parle pas de minutes, et n'utilise jamais les verdicts SHORTER/LONGER pour une séance de renfo.
- Quand une section « Conformité muscu (calcul déterministe) » est fournie, elle fait autorité sur la couverture du contenu : ton complianceScore ne peut pas être inférieur à son score structurel.
- Pour TEMPO / SEUIL / VO2 / RACE / fractionné VÉLO : la puissance moyenne, le NP et l'IF de la séance ENTIÈRE sont dilués par échauffement et récupérations. NE LES utilise PAS comme preuve que l'intensité cible n'a pas été atteinte.
- Si une section "Blocs de travail (stream puissance)" est fournie, juge l'INTENSITÉ sur ces blocs (watts / %FTP des blocs, temps au-dessus du seuil), pas sur avg/NP globaux. La durée totale de séance peut toujours être jugée séparément (séance plus courte/longue).
- COURSE : l'allure moyenne de la séance entière compte l'échauffement et le retour au calme ; elle n'est PAS l'allure du travail. Si une section "Bloc de travail (stream allure)" est fournie, juge l'INTENSITÉ uniquement sur l'allure du travail détecté face à la cible des étapes, et cite cette allure-là. Un travail tenu dans la cible mais plus court que prévu est une séance PLUS COURTE (SHORTER), jamais PLUS FACILE (EASIER).
- La cible chiffrée des étapes fait foi sur une note d'étape qui la contredirait (ex. « reste en zone 2 » sur une étape tempo).
- ÉTAPES [TRAVAIL] ET [bord] : la note se joue sur le TRAVAIL (au moins 80 % du score : volume tenu dans la cible, régularité, intensité). Les bords (échauffement, récupérations, retour au calme) portent un REPÈRE, pas une cible : un plafond et un ressenti RPE. Ne pénalise JAMAIS un bord fait plus lentement que son repère, ni des allures/watts variables sur un bord. Un bord compte seulement pour (a) sa présence et (b) le dépassement net de son plafond : échauffement trop vite avant le travail, récupérations trop rapides entre les répétitions (elles dégradent les suivantes), retour au calme couru à l'allure du travail. Un retour au calme écourté ou absent est une remarque, jamais plus de 5 points et jamais à lui seul un verdict SHORTER.
- N'affirme PAS que les intervalles « n'ont pas été effectués » si les blocs de travail montrent une puissance proche de la cible — parle plutôt d'écart de volume, de structure, ou de durée si c'est le cas.
- Les blocs stream sont une heuristique : ne prétends pas avoir vérifié une structure NxM exacte si les données ne le démontrent pas clairement.
- Si le FTP n'est pas fourni, ne compare PAS à un %FTP inventé et ne cite pas de watts cibles fictifs.
- Pour les séances d'endurance continues (sans section blocs de travail), durée et intensité globale restent des indicateurs valides.
- Dans le doute, accorde le bénéfice à l'athlète plutôt que de surpénaliser.

RÉÉVALUATION DU SUIVI PHYSIQUE (champ "physicalReassessments") :
- On te fournit UNIQUEMENT les douleurs et blessures ACTIVES (pas la posture, la mobilité ni autres suivis généraux).
- Propose une réévaluation UNIQUEMENT lorsque la consigne de la séance OU les notes/description de l'athlète sollicitent ou mentionnent explicitement la zone concernée (ex. test ciblant une douleur, consigne « arrêt immédiat si douleur fesse/ischio », gêne rapportée pendant la séance).
- Ne JAMAIS proposer de réévaluation pour la posture, la mobilité ou un suivi technique non lié à une douleur.
- Pour chaque réévaluation pertinente : recopie l'id EXACT de la note, pose une question courte et ciblée sur le ressenti pendant cette séance précise, et pré-remplis un commentaire rappelant le contexte (type de test, structure).
- Ne renseigne "suggestedSeverity" QUE si l'athlète a explicitement indiqué l'état de sa douleur dans ses notes/ressenti ; sinon mets null (c'est lui qui complétera).
- Si aucune douleur active n'est concernée par cette séance, laisse "physicalReassessments" vide.

Sois précis, bienveillant et concis. Réponds en français.

${COACH_COPY_STYLE_RULE}`;

/** What the athlete wrote about the session in SHARPIT. Nothing is fetched from Strava (ADR-126). */
function athleteNotes(activity: LinkedActivity): string | null {
  return activity.notes?.trim() || null;
}

/** A session whose only record comes from Strava is not analysed: it may not reach a model. */
function mayAnalyse(activity: LinkedActivity | null | undefined): activity is LinkedActivity {
  return Boolean(activity) && !isStravaOnly(activity!.source);
}

type CachedStream = { watts?: unknown; time?: unknown; distance?: unknown };

/** Cached stream only — never triggers a remote fetch during analysis. */
async function loadCachedStream(activityId: string): Promise<CachedStream | null> {
  const row = await prisma.activityStream.findUnique({
    where: { activityId },
    select: { available: true, data: true },
  });
  return row?.available && row.data ? (row.data as CachedStream) : null;
}

function numberSeries(raw: unknown): number[] | null {
  if (!Array.isArray(raw) || raw.length < 60) {
    return null;
  }
  return raw.map((v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0));
}

async function loadCachedWatts(activityId: string): Promise<number[] | null> {
  return numberSeries((await loadCachedStream(activityId))?.watts);
}

/** A quality run's work, read from its cached distance stream against the plan's step band. */
async function loadRunWork(
  planned: PlannedWithActivity,
  profile: Awaited<ReturnType<typeof getAthleteProfile>>,
): Promise<RunWorkSummary | null> {
  if (planned.activity?.type !== 'RUN' || planned.type !== 'RUN') {
    return null;
  }
  const thresholds = athleteThresholds(profile);
  const { prescription } = effectiveEndurancePrescription({
    sport: 'RUN',
    durationMin: planned.durationMin,
    intensity: planned.intensity,
    stored: planned.endurancePrescription,
    thresholds,
  });
  const target = runWorkTarget(prescription, thresholds);
  if (!target) {
    return null;
  }
  const stream = await loadCachedStream(planned.activity.id);
  const time = numberSeries(stream?.time);
  const distance = numberSeries(stream?.distance);
  return time && distance ? summarizeRunWork({ time, distance, target }) : null;
}

function formatAthleteThresholdsLine(
  profile: Awaited<ReturnType<typeof getAthleteProfile>>,
): string {
  if (!profile) {
    return '';
  }
  const zone2 = resolveZone2PaceSecPerKm({
    easyPaceSecPerKm: profile.runEasyPaceSecPerKm,
    thresholdPaceSecPerKm: profile.runThresholdPaceSecPerKm,
  });
  const parts = [
    isSet(profile.ftpW) ? `FTP ${profile.ftpW} W` : null,
    isSet(profile.lthr) ? `LTHR ${profile.lthr} bpm` : null,
    isSet(profile.maxHr) ? `FC max ${profile.maxHr} bpm` : null,
    fmtPace(profile.runThresholdPaceSecPerKm)
      ? `allure seuil ${fmtPace(profile.runThresholdPaceSecPerKm)}`
      : null,
    zone2.paceSecPerKm && fmtPace(zone2.paceSecPerKm)
      ? `allure Z2 ${fmtPace(zone2.paceSecPerKm)}${zone2.source === 'derived' ? ' (dérivée)' : ''}`
      : null,
  ].filter(Boolean);
  return parts.length > 0 ? `Seuils de l'athlète : ${parts.join(', ')}.\n\n` : '';
}

function buildSessionAnalysisPrompt(input: {
  planned: PlannedWithActivity;
  thresholds: AthleteThresholds;
  athleteDescription: string | null;
  ftpW: number | null;
  workSummary: BikeWorkSummary | null;
  runWork: RunWorkSummary | null;
  strengthCompliance: StrengthCompliance | null;
  physicalNotes: ActivePhysicalNote[];
}): string {
  const strengthBlock = input.strengthCompliance
    ? `\n# Conformité muscu (calcul déterministe)\n${formatStrengthCompliance(input.strengthCompliance)}\n`
    : '';
  return `# Séance PRÉVUE
${describePlanned(input.planned, { ftpW: input.ftpW, thresholds: input.thresholds })}

# Séance RÉALISÉE
${describeActual(input.planned.activity!, input.athleteDescription, {
  ftpW: input.ftpW,
  workSummary: input.workSummary,
  runWork: input.runWork,
})}${strengthBlock}
# Suivi physique actif de l'athlète
${describePhysicalNotes(input.physicalNotes)}`;
}

async function loadPlannedSessionAnalysisContext(
  athleteId: string,
  planned: PlannedWithActivity,
): Promise<{
  athleteDescription: string | null;
  profile: Awaited<ReturnType<typeof getAthleteProfile>>;
  physicalNotes: ActivePhysicalNote[];
  workSummary: BikeWorkSummary | null;
  runWork: RunWorkSummary | null;
}> {
  const [athleteDescription, profile, physicalNotes, watts] = await Promise.all([
    Promise.resolve(athleteNotes(planned.activity!)),
    getAthleteProfile(athleteId),
    getActivePhysicalNotes(athleteId),
    planned.activity!.type === 'BIKE'
      ? loadCachedWatts(planned.activity!.id)
      : Promise.resolve(null),
  ]);
  const ftpW = profile?.ftpW ?? null;
  const workSummary =
    watts && isSet(ftpW)
      ? summarizeBikeWorkBlocks({
          watts,
          ftpW,
          intensity: planned.intensity,
          description: planned.description,
        })
      : null;
  const runWork = await loadRunWork(planned, profile);
  return { athleteDescription, profile, physicalNotes, workSummary, runWork };
}

export async function analyzePlannedSession(
  athleteId: string,
  id: string,
): Promise<SessionAnalysis | null> {
  const planned = await getPlannedSessionById(athleteId, id);
  if (!planned?.activity) {
    return null;
  }
  const origin = await whyNoModel(athleteId, planned.activity);
  if (origin) {
    return computedCompliance(athleteId, planned, origin);
  }

  const { athleteDescription, profile, physicalNotes, workSummary, runWork } =
    await loadPlannedSessionAnalysisContext(athleteId, planned);
  const ftpW = profile?.ftpW ?? null;
  const strengthCompliance = resolveStrengthCompliance(planned);
  const prompt = `${formatAthleteThresholdsLine(profile)}${buildSessionAnalysisPrompt({
    planned,
    thresholds: athleteThresholds(profile),
    athleteDescription,
    ftpW,
    workSummary,
    runWork,
    strengthCompliance,
    physicalNotes,
  })}`;

  const { output, usage } = await generateText({
    model: COACH_MODEL,
    output: Output.object({ schema: sessionAnalysisSchema }),
    system: inAnswerLanguage(ANALYSIS_SYSTEM),
    prompt,
    providerOptions: coachAnalysisGatewayOptions,
  });
  void recordAiUsage(athleteId, 'analysis', { ...usage, model: COACH_MODEL });

  if (!output) {
    return null;
  }

  const painIds = new Set(painInjuryNotes(physicalNotes).map((n) => n.id));
  const physicalReassessments = (output.physicalReassessments ?? []).filter((r) =>
    painIds.has(r.noteId),
  );

  return applyRunPaceGuard(
    applyStrengthScoringGuards(
      sanitizeSessionAnalysisCopy({ ...output, physicalReassessments }),
      planned.type,
      strengthCompliance,
    ),
    runWork,
    {
      plannedDurationMin: planned.durationMin,
      actualDurationSec: planned.activity.duration,
      plannedCooldownSec: plannedCooldownSec(planned, athleteThresholds(profile)),
    },
  );
}

/**
 * Why no model may read the session, or null when one may: Strava's terms (ADR-126), then the
 * coaching being Pro (ADR-097) and the AI consent. Every athlete still gets the computed reading
 * (ADR-196).
 */
async function whyNoModel(
  athleteId: string,
  activity: LinkedActivity,
): Promise<ComputedOrigin | null> {
  if (!mayAnalyse(activity)) {
    return 'strava';
  }
  const modelMayRun =
    isCoachConfigured() &&
    (await isProAthlete(athleteId)) &&
    (await athleteHasAiProcessingConsent(athleteId));
  return modelMayRun ? null : 'no-model';
}

/**
 * The reading of a session no model may read: computed from its figures, no prompt, no call
 * (ADR-173). A strength session is read on its sets, never its minutes (ADR-196).
 */
async function computedCompliance(
  athleteId: string,
  planned: PlannedWithActivity,
  origin: ComputedOrigin,
): Promise<SessionAnalysis | null> {
  if (planned.type === 'STRENGTH') {
    const strength = resolveStrengthCompliance(planned);
    return strength ? computeStrengthReading(strength, currentLocale(), origin) : null;
  }
  const activity = planned.activity!;
  const [profile, watts] = await Promise.all([
    getAthleteProfile(athleteId),
    activity.type === 'BIKE' ? loadCachedWatts(activity.id) : Promise.resolve(null),
  ]);
  const ftpW = profile?.ftpW ?? null;
  const power = activity.bikeMetrics?.normalizedPower ?? activity.bikeMetrics?.avgPower ?? null;
  return computeSessionCompliance({
    plannedDurationMin: planned.durationMin,
    actualDurationSec: activity.duration,
    plannedCooldownSec: plannedCooldownSec(planned, athleteThresholds(profile)),
    intensity: planned.intensity,
    intensityPct: power && ftpW ? (power / ftpW) * 100 : null,
    work:
      watts && ftpW
        ? summarizeBikeWorkBlocks({
            watts,
            ftpW,
            intensity: planned.intensity,
            description: planned.description,
          })
        : null,
    locale: currentLocale(),
    origin,
  });
}

/** Prescribed vs realized sets — null unless both sides exist. */
function resolveStrengthCompliance(planned: PlannedWithActivity): StrengthCompliance | null {
  if (planned.type !== 'STRENGTH' || !planned.activity) {
    return null;
  }
  const prescription = parseStrengthPrescription(planned.strengthPrescription);
  if (!prescription) {
    return null;
  }
  return computeStrengthCompliance(prescription.sets, planned.activity.strengthSets);
}

const BRICK_SYSTEM = `Tu es un entraîneur expert en triathlon et en sports d'enchaînement (brick). On te donne un enchaînement multisport (ex. vélo → course) avec, pour chaque sport, ce qui était PRÉVU et ce qui a été RÉELLEMENT réalisé, dans l'ordre.

Analyse l'enchaînement DANS SON ENSEMBLE, pas chaque sport isolément :
- overallScore : 0-100, qualité globale d'exécution du brick (respect des consignes ET gestion de l'enchaînement).
- summary : synthèse globale en 1-2 phrases.
- transition : LE point clé. Évalue l'enchaînement entre les sports : dérive cardiaque entre la fin d'un sport et le début du suivant, perte d'allure/puissance en sortie de vélo (jambes « lourdes »), capacité à retrouver son rythme cible dans les premières minutes. Appuie-toi sur les chiffres (FC, allure, puissance) et sur les temps de transition fournis.
- remarks : remarques factuelles et exploitables sur l'ensemble.
- recommendation : un conseil concret pour mieux réussir les prochains bricks.

Chaque sport liste ses étapes [TRAVAIL] et [bord] : juge chaque sport sur son TRAVAIL. Un bord porte un repère (plafond + RPE), pas une cible : ne pénalise jamais un bord fait plus lentement que son repère ; seuls comptent sa présence et le dépassement net de son plafond.

Si l'athlète a donné son évaluation (RPE global, note des transitions, ressenti, notes), confronte-la aux chiffres : un ressenti qui contredit les données est une information, pas une erreur.

Réponds en français, sois précis et concis.

${COACH_COPY_STYLE_RULE}`;

function sanitizeSessionAnalysisCopy(analysis: SessionAnalysis): SessionAnalysis {
  return {
    ...analysis,
    summary: sanitizeCoachCopy(analysis.summary),
    remarks: analysis.remarks.map(sanitizeCoachCopy),
    strengths: (analysis.strengths ?? []).map(sanitizeCoachCopy).filter(Boolean).slice(0, 4),
    improvements: (analysis.improvements ?? []).map(sanitizeCoachCopy).filter(Boolean).slice(0, 4),
    scoreTags: (analysis.scoreTags ?? []).slice(0, 4),
    recommendation: sanitizeCoachCopy(analysis.recommendation),
    physicalReassessments: analysis.physicalReassessments?.map((item) => ({
      ...item,
      question: sanitizeCoachCopy(item.question),
      comment: sanitizeCoachCopy(item.comment),
    })),
  };
}

function sanitizeBrickAnalysisCopy(analysis: BrickAnalysis): BrickAnalysis {
  return {
    ...analysis,
    summary: sanitizeCoachCopy(analysis.summary),
    transition: sanitizeCoachCopy(analysis.transition),
    remarks: analysis.remarks.map(sanitizeCoachCopy),
    recommendation: sanitizeCoachCopy(analysis.recommendation),
  };
}

function fmtClock(d: Date): string {
  return `${d.getHours().toString().padStart(2, '0')}:${d
    .getMinutes()
    .toString()
    .padStart(2, '0')}`;
}

/**
 * Analyse GLOBALE d'un brick : agrège les jambes (prévu + réalisé) et évalue
 * les transitions (dérive FC, sortie de vélo). Renvoie null si le brick n'a pas
 * au moins 2 jambes toutes liées à une activité réalisée.
 */
export function buildBrickLegBlock(input: {
  leg: Awaited<ReturnType<typeof getBrickSessions>>[number];
  index: number;
  description: string | null;
  ftpW: number | null;
  thresholds: AthleteThresholds;
  workSummary: BikeWorkSummary | null;
}): string {
  const header = `## Sport ${input.index + 1} : ${TYPE_FR[input.leg.type] ?? input.leg.type}`;
  return `${header}
### Prévu
${describePlanned(input.leg, { ftpW: input.ftpW, thresholds: input.thresholds })}
### Réalisé
${describeActual(input.leg.activity!, input.description, {
  ftpW: input.ftpW,
  workSummary: input.workSummary,
})}`;
}

function describeBrickTransition(
  prevLeg: Awaited<ReturnType<typeof getBrickSessions>>[number],
  currLeg: Awaited<ReturnType<typeof getBrickSessions>>[number],
): string | null {
  const prev = prevLeg.activity!;
  const curr = currLeg.activity!;
  if (prev.duration === undefined || prev.duration === null) {
    return null;
  }
  const prevEnd = new Date(new Date(prev.date).getTime() + prev.duration * 1000);
  const currStart = new Date(curr.date);
  const gapMin = Math.round((currStart.getTime() - prevEnd.getTime()) / 60000);
  const label = `${TYPE_FR[prevLeg.type]} → ${TYPE_FR[currLeg.type]}`;
  if (gapMin >= 0 && gapMin <= 120) {
    return `${label} : ~${gapMin} min entre la fin (${fmtClock(prevEnd)}) et le départ suivant (${fmtClock(currStart)}).`;
  }
  return `${label} : transition non déterminable de façon fiable (sports peut-être non enregistrés à la suite).`;
}

function describeBrickTransitions(legs: Awaited<ReturnType<typeof getBrickSessions>>): string[] {
  const transitions: string[] = [];
  for (let i = 1; i < legs.length; i++) {
    const line = describeBrickTransition(legs[i - 1], legs[i]);
    if (line) {
      transitions.push(line);
    }
  }
  return transitions;
}

export async function analyzeBrick(
  athleteId: string,
  brickGroupId: string,
): Promise<BrickAnalysis | null> {
  const legs = await getBrickSessions(athleteId, brickGroupId);
  if (legs.length < 2) {
    return null;
  }
  if (
    legs.some((l) => !mayAnalyse(l.activity)) ||
    !(await athleteHasAiProcessingConsent(athleteId))
  ) {
    return null;
  }

  const [profile, evaluation, descriptions, wattsList] = await Promise.all([
    getAthleteProfile(athleteId),
    getBrickEvaluation(athleteId, brickGroupId),
    Promise.resolve(legs.map((l) => athleteNotes(l.activity!))),
    Promise.all(
      legs.map((l) =>
        l.type === 'BIKE' && l.activity ? loadCachedWatts(l.activity.id) : Promise.resolve(null),
      ),
    ),
  ]);

  const ftpW = profile?.ftpW ?? null;
  const thresholds = athleteThresholds(profile);

  const legBlocks = legs.map((leg, i) =>
    buildBrickLegBlock({
      leg,
      index: i,
      description: descriptions[i],
      ftpW,
      thresholds,
      workSummary:
        wattsList[i] && isSet(ftpW)
          ? summarizeBikeWorkBlocks({
              watts: wattsList[i]!,
              ftpW,
              intensity: leg.intensity,
              description: leg.description,
            })
          : null,
    }),
  );

  const transitions = describeBrickTransitions(legs);
  const athleteVerdict = describeBrickEvaluation(evaluation);
  const prompt = `${formatAthleteThresholdsLine(profile)}# Brick : ${legs.length} sports enchaînés (${legs.map((l) => TYPE_FR[l.type] ?? l.type).join(' → ')})

${legBlocks.join('\n\n')}

# Transitions estimées
${transitions.length ? transitions.join('\n') : 'Aucune donnée de transition exploitable.'}${athleteVerdict ? `\n\n${athleteVerdict}` : ''}`;

  const { output, usage } = await generateText({
    model: COACH_MODEL,
    output: Output.object({ schema: brickAnalysisSchema }),
    system: inAnswerLanguage(BRICK_SYSTEM),
    prompt,
    providerOptions: coachAnalysisGatewayOptions,
  });
  void recordAiUsage(athleteId, 'analysis', { ...usage, model: COACH_MODEL });

  return output ? sanitizeBrickAnalysisCopy(output) : output;
}

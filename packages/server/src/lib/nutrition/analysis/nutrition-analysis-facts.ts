/**
 * Deterministic facts for one logged nutrition day.
 *
 * Pure: no I/O. Every number the coach reading may quote is computed here, so
 * the model interprets and phrases but never invents a figure. The facts are
 * also the regeneration key — their hash changes exactly when the inputs do.
 */

import {
  CARBOHYDRATE_G_PER_KG,
  FIBRE_MIN_G,
  KCAL_PER_G,
  LOAD_BAND_MAX_MINUTES,
  LOAD_BAND_MIN_TSS,
  PLAUSIBLE_LOG_SHARE,
  PROTEIN_G_PER_KG,
  PROTEIN_PER_MEAL_G_PER_KG,
  SUGAR_ENERGY_SHARE_WATCH,
  WEIGHT_MAINTAIN_TOLERANCE_KG,
  type TrainingLoadBand,
} from './nutrition-analysis-bands';
import {
  dietCarbCeilingG,
  findDietConflicts,
  type DietConflict,
} from './nutrition-analysis-diet-rules';

export type BandStatus = 'below' | 'within' | 'above';
/** Whose target it is: the one the athlete set, or the published band. */
export type TargetSource = 'athlete' | 'reference';

export type NutritionAnalysisMealInput = {
  label: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  entries: readonly {
    name: string;
    /** « HH:MM » when the athlete said when it was eaten (ADR-137). */
    time?: string;
    calories: number;
    protein: number;
    carbs: number;
    fat: number;
  }[];
};

export type NutritionAnalysisSessionInput = {
  type: string;
  minutes: number | null;
  tss: number | null;
  /** Local start, « HH:MM ». Read only by `timing`, so a day without food times keeps its hash. */
  start?: string | null;
};

export type NutritionAnalysisPlannedInput = {
  type: string;
  title: string | null;
  minutes: number | null;
  intensity: string | null;
};

export type NutritionAnalysisInput = {
  day: string;
  complete: boolean;
  /** Labels of the meals skipped on purpose (ADR-113). */
  skippedMeals?: readonly string[];
  totals: {
    calories: number;
    protein: number;
    carbohydrates: number;
    fat: number;
    fiber: number | null;
    sugar: number | null;
  };
  meals: readonly NutritionAnalysisMealInput[];
  /** MyFitnessPal calorie goal + exercise calories, when the athlete has a goal. */
  energyBudgetKcal: number | null;
  /** The athlete's own daily goals, in grams. */
  goals?: { proteinG: number | null; carbsG: number | null };
  weightKg: number | null;
  targetWeightKg: number | null;
  /** Optional: absent from inputs built before it existed. */
  measuredMaintenanceKcal?: number | null;
  diet: { ids: readonly string[]; labels: readonly string[] };
  sessions: readonly NutritionAnalysisSessionInput[];
  nextDayPlanned: readonly NutritionAnalysisPlannedInput[];
};

export type NutritionAnalysisFacts = {
  day: string;
  logging: {
    entryCount: number;
    mealCount: number;
    complete: boolean;
    /** What was written is a minimum: what it does not reach may have been eaten all the same. */
    partial: boolean;
    skippedMeals: string[];
  };
  totals: NutritionAnalysisInput['totals'];
  weightKg: number | null;
  load: {
    band: TrainingLoadBand;
    trainingMinutes: number;
    tss: number | null;
    sessions: NutritionAnalysisSessionInput[];
  };
  nextDayPlanned: NutritionAnalysisPlannedInput[];
  fuel: {
    carbsGPerKg: number | null;
    /**
     * The athlete's own goal, else the band of the day's load. Null under a declared low-carb diet
     * (see dietCarbCeilingG), and when a day written in part does not reach it.
     */
    carbTargetGPerKg: { min: number; max: number } | null;
    carbTargetFrom: TargetSource | null;
    carbStatus: BandStatus | null;
    dietCarbCeilingG: number | null;
    proteinGPerKg: number | null;
    proteinTargetGPerKg: { min: number; max: number } | null;
    proteinTargetFrom: TargetSource | null;
    proteinStatus: BandStatus | null;
    mealsReachingProteinDose: number | null;
    mealsWithFood: number;
  };
  quality: {
    fiberG: number | null;
    fiberBelowFloor: boolean | null;
    sugarG: number | null;
    sugarEnergyShare: number | null;
    sugarWatch: boolean | null;
  };
  diet: { ids: string[]; labels: string[]; conflicts: DietConflict[] };
  weightGoal: {
    targetKg: number;
    currentKg: number | null;
    direction: 'lose' | 'gain' | 'maintain' | null;
    energyBudgetKcal: number | null;
    energyBalanceKcal: number | null;
    /** Energy that held the athlete's weight over the last four weeks, from diary and scale. */
    measuredMaintenanceKcal: number | null;
  } | null;
  meals: NutritionAnalysisMealInput[];
  /**
   * When the day was eaten, set only when at least one food carries a time (ADR-137) — absent,
   * the facts (and their hash) are those of a day logged before times existed.
   */
  timing?: NutritionAnalysisTiming;
};

export type NutritionAnalysisTiming = {
  timedEntries: number;
  firstEaten: string;
  lastEaten: string;
  /** Each meal with a timed food: its first and last time. */
  meals: { meal: string; from: string; to: string }[];
  /** The day's sessions whose start is known, to read what was eaten around them. */
  sessions: { type: string; start: string; minutes: number | null }[];
};

function round(value: number, decimals = 1): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function perKg(grams: number, weightKg: number | null): number | null {
  return weightKg && weightKg > 0 ? round(grams / weightKg, 2) : null;
}

function bandStatus(value: number | null, band: { min: number; max: number }): BandStatus | null {
  if (value === null) {
    return null;
  }
  if (value < band.min) {
    return 'below';
  }
  return value > band.max ? 'above' : 'within';
}

export function trainingLoadBand(trainingMinutes: number): TrainingLoadBand {
  if (trainingMinutes <= LOAD_BAND_MAX_MINUTES.rest) {
    return 'rest';
  }
  const bands = ['light', 'moderate', 'high'] as const;
  return bands.find((band) => trainingMinutes <= LOAD_BAND_MAX_MINUTES[band]) ?? 'very_high';
}

const BAND_ORDER: readonly TrainingLoadBand[] = ['rest', 'light', 'moderate', 'high', 'very_high'];

/** The band the day's stress alone puts it in; null when it says nothing. */
export function stressLoadBand(tss: number | null): TrainingLoadBand | null {
  if (tss === null) {
    return null;
  }
  if (tss >= LOAD_BAND_MIN_TSS.high) {
    return 'high';
  }
  return tss >= LOAD_BAND_MIN_TSS.moderate ? 'moderate' : null;
}

function higherBand(a: TrainingLoadBand, b: TrainingLoadBand | null): TrainingLoadBand {
  return b !== null && BAND_ORDER.indexOf(b) > BAND_ORDER.indexOf(a) ? b : a;
}

function buildLoad(sessions: readonly NutritionAnalysisSessionInput[]) {
  const trainingMinutes = sessions.reduce((sum, session) => sum + (session.minutes ?? 0), 0);
  const tssValues = sessions.map((session) => session.tss).filter((tss) => tss !== null);
  const tss =
    tssValues.length > 0 ? Math.round(tssValues.reduce((sum, value) => sum + value, 0)) : null;
  return {
    band: higherBand(trainingLoadBand(trainingMinutes), stressLoadBand(tss)),
    trainingMinutes,
    tss,
    sessions: [...sessions],
  };
}

type Band = { min: number; max: number };
type Held = { target: Band | null; from: TargetSource | null; status: BandStatus | null };

const UNKNOWN: Held = { target: null, from: null, status: null };

/**
 * An intake against the athlete's own goal, else the published band. From a day written in part only
 * « reached » can be concluded: short of it, neither the target nor the gap is given to the model.
 */
function heldTo(
  intakeGPerKg: number | null,
  reference: Band,
  goalGPerKg: number | null,
  partial: boolean,
): Held {
  const target =
    goalGPerKg === null
      ? { ...reference }
      : { min: goalGPerKg, max: Math.max(goalGPerKg, reference.max) };
  const status = bandStatus(intakeGPerKg, target);
  return partial && status === 'below'
    ? UNKNOWN
    : { target, from: goalGPerKg === null ? 'reference' : 'athlete', status };
}

/** Three main meals written down do not make a whole day when their energy cannot be one. */
function isPartial(input: NutritionAnalysisInput): boolean {
  if (!input.complete) {
    return true;
  }
  const budget = input.energyBudgetKcal;
  const skipped = input.skippedMeals?.length ?? 0;
  return budget !== null && skipped === 0 && input.totals.calories < budget * PLAUSIBLE_LOG_SHARE;
}

function buildFuel(input: NutritionAnalysisInput, band: TrainingLoadBand, partial: boolean) {
  const carbsGPerKg = perKg(input.totals.carbohydrates, input.weightKg);
  const ceilingG = dietCarbCeilingG(input.diet.ids);
  const proteinGPerKg = perKg(input.totals.protein, input.weightKg);
  const goal = (grams: number | null | undefined) => (grams ? perKg(grams, input.weightKg) : null);
  const carbs =
    ceilingG === null
      ? heldTo(carbsGPerKg, CARBOHYDRATE_G_PER_KG[band], goal(input.goals?.carbsG), partial)
      : UNKNOWN;
  const protein = heldTo(proteinGPerKg, PROTEIN_G_PER_KG, goal(input.goals?.proteinG), partial);
  const mealsWithFood = input.meals.filter((meal) => meal.calories > 0);
  const doseG = input.weightKg ? input.weightKg * PROTEIN_PER_MEAL_G_PER_KG : null;
  return {
    carbsGPerKg,
    carbTargetGPerKg: carbs.target,
    carbTargetFrom: carbs.from,
    carbStatus: carbs.status,
    dietCarbCeilingG: ceilingG,
    proteinGPerKg,
    proteinTargetGPerKg: protein.target,
    proteinTargetFrom: protein.from,
    proteinStatus: protein.status,
    mealsReachingProteinDose:
      doseG === null || partial
        ? null
        : mealsWithFood.filter((meal) => meal.protein >= doseG).length,
    mealsWithFood: mealsWithFood.length,
  };
}

function sugarEnergyShare(sugarG: number | null, calories: number): number | null {
  if (sugarG === null || calories <= 0) {
    return null;
  }
  return round((sugarG * KCAL_PER_G.carbohydrates) / calories, 2);
}

function fiberBelowFloor(fiberG: number | null, partial: boolean): boolean | null {
  if (fiberG === null) {
    return null;
  }
  const isBelow = fiberG < FIBRE_MIN_G;
  return isBelow && partial ? null : isBelow;
}

function buildQuality(totals: NutritionAnalysisInput['totals'], partial: boolean) {
  const share = sugarEnergyShare(totals.sugar, totals.calories);
  return {
    fiberG: totals.fiber === null ? null : round(totals.fiber),
    fiberBelowFloor: fiberBelowFloor(totals.fiber, partial),
    sugarG: totals.sugar === null ? null : round(totals.sugar),
    sugarEnergyShare: share,
    sugarWatch: share === null ? null : share > SUGAR_ENERGY_SHARE_WATCH,
  };
}

function weightDirection(currentKg: number | null, targetKg: number) {
  if (currentKg === null) {
    return null;
  }
  const delta = targetKg - currentKg;
  if (Math.abs(delta) <= WEIGHT_MAINTAIN_TOLERANCE_KG) {
    return 'maintain' as const;
  }
  return delta < 0 ? ('lose' as const) : ('gain' as const);
}

function buildWeightGoal(
  input: NutritionAnalysisInput,
  partial: boolean,
): NutritionAnalysisFacts['weightGoal'] {
  if (input.targetWeightKg === null) {
    return null;
  }
  // The gap between a minimum and a budget is no deficit.
  const budget = partial ? null : input.energyBudgetKcal;
  return {
    targetKg: input.targetWeightKg,
    currentKg: input.weightKg,
    direction: weightDirection(input.weightKg, input.targetWeightKg),
    energyBudgetKcal: budget,
    energyBalanceKcal: budget === null ? null : Math.round(input.totals.calories - budget),
    measuredMaintenanceKcal: input.measuredMaintenanceKcal ?? null,
  };
}

function dietEntries(meals: readonly NutritionAnalysisMealInput[]) {
  return meals.flatMap((meal) =>
    meal.entries.map((entry) => ({ meal: meal.label, name: entry.name })),
  );
}

export function countLoggedEntries(meals: readonly NutritionAnalysisMealInput[]): number {
  return meals.reduce((sum, meal) => sum + meal.entries.length, 0);
}

/** « HH:MM » sorts as the clock does. */
function byClock(a: string, b: string): number {
  return a.localeCompare(b);
}

export function buildTiming(
  meals: readonly NutritionAnalysisMealInput[],
  sessions: readonly NutritionAnalysisSessionInput[],
): NutritionAnalysisTiming | undefined {
  const times = meals.flatMap((meal) => meal.entries.flatMap((entry) => entry.time ?? []));
  if (times.length === 0) {
    return undefined;
  }
  const sorted = [...times].sort(byClock);
  return {
    timedEntries: times.length,
    firstEaten: sorted[0]!,
    lastEaten: sorted.at(-1)!,
    meals: meals.flatMap((meal) => {
      const own = meal.entries.flatMap((entry) => entry.time ?? []).sort(byClock);
      return own.length === 0 ? [] : [{ meal: meal.label, from: own[0]!, to: own.at(-1)! }];
    }),
    sessions: sessions.flatMap((session) =>
      session.start ? [{ type: session.type, start: session.start, minutes: session.minutes }] : [],
    ),
  };
}

/** The sessions as the facts carry them: their start lives in `timing` only. */
function factSessions(sessions: readonly NutritionAnalysisSessionInput[]) {
  return sessions.map(({ type, minutes, tss }) => ({ type, minutes, tss }));
}

export function buildNutritionAnalysisFacts(raw: NutritionAnalysisInput): NutritionAnalysisFacts {
  // Weigh-ins come back as 81.082000000001 — one decimal is what the athlete reads.
  const input = { ...raw, weightKg: raw.weightKg === null ? null : round(raw.weightKg) };
  const load = buildLoad(factSessions(input.sessions));
  const partial = isPartial(input);
  const timing = buildTiming(input.meals, input.sessions);
  return {
    day: input.day,
    logging: {
      entryCount: countLoggedEntries(input.meals),
      mealCount: input.meals.filter((meal) => meal.calories > 0).length,
      complete: input.complete,
      partial,
      skippedMeals: [...(input.skippedMeals ?? [])],
    },
    totals: { ...input.totals },
    weightKg: input.weightKg,
    load,
    nextDayPlanned: [...input.nextDayPlanned],
    fuel: buildFuel(input, load.band, partial),
    quality: buildQuality(input.totals, partial),
    diet: {
      ids: [...input.diet.ids],
      labels: [...input.diet.labels],
      conflicts: findDietConflicts({
        dietIds: input.diet.ids,
        entries: dietEntries(input.meals),
        carbohydratesG: input.totals.carbohydrates,
      }),
    },
    weightGoal: buildWeightGoal(input, partial),
    meals: input.meals.map((meal) => ({ ...meal, entries: [...meal.entries] })),
    ...(timing ? { timing } : {}),
  };
}

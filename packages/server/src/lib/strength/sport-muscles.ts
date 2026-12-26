import type { Muscle } from './muscle-freshness';

/** Hard sets per TSS point a sport puts on each muscle it uses. */
export type MuscleShares = Partial<Record<Muscle, number>>;

/** Sprints, stops and changes of direction: the legs brake as they do running, the groin more. */
const FIELD: MuscleShares = {
  quads: 1 / 13,
  hamstrings: 1 / 14,
  calves: 1 / 13,
  adductors: 1 / 16,
  glutes: 1 / 20,
};
/** The same feet over a shorter court, jumping and throwing. */
const COURT: MuscleShares = {
  quads: 1 / 15,
  calves: 1 / 13,
  hamstrings: 1 / 22,
  glutes: 1 / 22,
  delts: 1 / 40,
};
const RACKET: MuscleShares = {
  quads: 1 / 18,
  calves: 1 / 16,
  adductors: 1 / 26,
  glutes: 1 / 28,
  forearms: 1 / 24,
  delts: 1 / 30,
};
const CLIMBING: MuscleShares = {
  forearms: 1 / 10,
  lats: 1 / 14,
  biceps: 1 / 18,
  'upper back': 1 / 20,
  abs: 1 / 30,
};
const DOWNHILL: MuscleShares = {
  quads: 1 / 14,
  glutes: 1 / 24,
  adductors: 1 / 28,
  hamstrings: 1 / 36,
  calves: 1 / 40,
};
/** Skis, poles: legs and back share the push. */
const NORDIC: MuscleShares = {
  quads: 1 / 28,
  glutes: 1 / 30,
  lats: 1 / 32,
  triceps: 1 / 32,
  adductors: 1 / 45,
  abs: 1 / 45,
};
const SKATING: MuscleShares = { quads: 1 / 20, glutes: 1 / 20, adductors: 1 / 24, calves: 1 / 50 };
const ROWING: MuscleShares = {
  'upper back': 1 / 24,
  lats: 1 / 26,
  quads: 1 / 28,
  glutes: 1 / 34,
  hamstrings: 1 / 40,
  biceps: 1 / 40,
  spine: 1 / 40,
};
const PADDLING: MuscleShares = {
  lats: 1 / 24,
  'upper back': 1 / 26,
  delts: 1 / 30,
  abs: 1 / 30,
  forearms: 1 / 30,
};
/** Held by a rope or a sail, on bent legs. */
const TOWED: MuscleShares = {
  forearms: 1 / 18,
  quads: 1 / 24,
  'upper back': 1 / 28,
  biceps: 1 / 34,
  abs: 1 / 34,
};
const COMBAT: MuscleShares = {
  delts: 1 / 18,
  triceps: 1 / 26,
  abs: 1 / 26,
  calves: 1 / 28,
  quads: 1 / 32,
};
const STAIRS: MuscleShares = { quads: 1 / 20, glutes: 1 / 22, calves: 1 / 26 };
const BOUNCING: MuscleShares = { calves: 1 / 11, quads: 1 / 28 };
const DANCE: MuscleShares = { calves: 1 / 22, quads: 1 / 28, glutes: 1 / 34 };
const WALKING: MuscleShares = { quads: 1 / 45, calves: 1 / 50, glutes: 1 / 50 };
const WHOLE_BODY: MuscleShares = {
  quads: 1 / 24,
  glutes: 1 / 28,
  abs: 1 / 28,
  delts: 1 / 36,
  pectorals: 1 / 40,
};

/**
 * What a sport the plan does not hold puts on the muscles, by the name the watch gave it
 * (ADR-224, ADR-235). A sport left out says nothing of its muscles: golf, sailing or fishing tire
 * no muscle enough to hold a session back, and an unknown name is no guess.
 */
const MUSCLES_BY_SPORT: Readonly<Record<string, MuscleShares>> = {
  soccer: FIELD,
  rugby: FIELD,
  american_football: FIELD,
  field_hockey: FIELD,
  lacrosse: FIELD,
  ultimate_disc: FIELD,
  team_sports: FIELD,
  basketball: COURT,
  volleyball: COURT,
  tennis: RACKET,
  padel: RACKET,
  squash: RACKET,
  badminton: RACKET,
  pickleball: RACKET,
  racquetball: RACKET,
  platform_tennis: RACKET,
  racket_sports: RACKET,
  bouldering: CLIMBING,
  indoor_climbing: CLIMBING,
  rock_climbing: CLIMBING,
  resort_skiing: DOWNHILL,
  resort_skiing_snowboarding: DOWNHILL,
  snowboarding: DOWNHILL,
  winter_sports: DOWNHILL,
  backcountry_skiing: NORDIC,
  backcountry_snowboarding: NORDIC,
  cross_country_skiing: NORDIC,
  cross_country_indoor_skiing: NORDIC,
  skate_skiing: NORDIC,
  skating: SKATING,
  ice_hockey: SKATING,
  inline_skating: SKATING,
  rowing: ROWING,
  indoor_rowing: ROWING,
  kayaking: PADDLING,
  paddling: PADDLING,
  stand_up_paddleboarding: PADDLING,
  whitewater_rafting: PADDLING,
  surfing: PADDLING,
  wakeboarding: TOWED,
  waterskiing: TOWED,
  kiteboarding: TOWED,
  windsurfing: TOWED,
  boxing: COMBAT,
  mixed_martial_arts: COMBAT,
  stair_climbing: STAIRS,
  floor_climbing: STAIRS,
  elliptical: STAIRS,
  jump_rope: BOUNCING,
  dance: DANCE,
  snow_shoe: WALKING,
  hiit: WHOLE_BODY,
  indoor_cardio: WHOLE_BODY,
};

export function musclesOfSport(sport: string | null | undefined): MuscleShares | null {
  return sport && Object.hasOwn(MUSCLES_BY_SPORT, sport) ? MUSCLES_BY_SPORT[sport] : null;
}

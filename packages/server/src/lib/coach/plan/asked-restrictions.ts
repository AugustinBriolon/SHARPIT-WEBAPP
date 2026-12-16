import { addDays, format } from 'date-fns';
import type { GateRestriction } from '@sharpit/app/lib/plan-gate/types';
import {
  TRAVEL_DISCIPLINES,
  type TravelDiscipline,
} from '@sharpit/app/lib/travel-context/disciplines';

/** `Date#getDay` of each day as athletes write it, in the app's two languages. */
const DAYS: readonly (readonly [RegExp, readonly number[]])[] = [
  [/week-?\s?ends?/, [6, 0]],
  [/lundis?|mondays?/, [1]],
  [/mardis?|tuesdays?/, [2]],
  [/mercredis?|wednesdays?/, [3]],
  [/jeudis?|thursdays?/, [4]],
  [/vendredis?|fridays?/, [5]],
  [/samedis?|saturdays?/, [6]],
  [/dimanches?|sundays?/, [0]],
];

const SPORTS: readonly (readonly [RegExp, TravelDiscipline])[] = [
  [/course( a pied)?|courir|running|run/, 'RUN'],
  [/velo|cyclisme|home[- ]?trainer|cycling|bike|biking/, 'BIKE'],
  [/natation|piscine|nager|nage|swimming|swim|pool/, 'SWIM'],
  [/renfo(rcement)?|muscu(lation)?|strength|weights|gym/, 'STRENGTH'],
];

const NOT = String.raw`(?:sans|pas d[eu]|pas d'|aucune?|no|without)\s+(?:seances? de |the )?`;
/** « Libre » alone is not rest: « je suis libre samedi » offers the day. Only the week-end's is. */
const REST = /\b(repos|off|rest|rien|pas de seance|aucune seance|nothing|no session)\b/;
const FREE_WEEKEND = /week-?\s?end libre|free week-?\s?end/;

/**
 * The plain refusals in what the athlete typed, as windows like a trip's (ADR-199): a free week-end,
 * a rest day, a sport left out. Told to the coach in words only, « Week-end libre » lost two times
 * in three to the days usually trained. Anything else stays the coach's to read.
 */
export function askedRestrictions(
  focus: string | null | undefined,
  start: Date,
  days: number,
): GateRestriction[] {
  const text = (focus ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/’/g, "'");

  return text.split(/[,;.\n]| et | mais | and | but /).flatMap((part): GateRestriction[] => {
    const named = DAYS.flatMap(([word, weekdays]) =>
      new RegExp(`\\b(?:${word.source})\\b`).test(part) ? weekdays : [],
    );
    const refused = SPORTS.filter(([word]) =>
      // « sans course longue » refuses a kind of run, not running.
      new RegExp(
        `\\b${NOT}(?:${word.source})(?=$|\\s*$|\\s+(?:le|la|ce|cette|on|this|les)\\b)`,
      ).test(part),
    ).map(([, sport]) => sport);
    const isRest = FREE_WEEKEND.test(part) || (named.length > 0 && REST.test(part));
    if (!isRest && refused.length === 0) {
      return [];
    }
    return Array.from({ length: days }, (_, offset) => addDays(start, offset))
      .filter((date) => named.length === 0 || named.includes(date.getDay()))
      .map((date) => {
        const day = format(date, 'yyyy-MM-dd');
        return {
          label: 'Ta demande',
          startDate: day,
          endDate: day,
          trainingConstraint: isRest ? 'NONE' : 'FULL',
          allowedDisciplines: isRest
            ? []
            : TRAVEL_DISCIPLINES.filter((sport) => !refused.includes(sport)),
        };
      });
  });
}

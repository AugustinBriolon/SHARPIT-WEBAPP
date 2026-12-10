'use client';

import {
  estimatedMaxHr,
  type HrInputs,
  type HrMethod,
  type HrRow,
  hrZones,
  inRange,
  LIMITS,
} from '@/tools/training-calculators';
import {
  CopyResultLink,
  NumberField,
  ResultTable,
  Segmented,
  TOOL_CARD,
  WorkedCalculation,
  ZoneScale,
} from './tool-parts';
import { parseNumber, useQueryParam } from './use-query-param';

const METHODS = [
  { value: 'max', label: '% FC max' },
  { value: 'reserve', label: 'Réserve' },
  { value: 'threshold', label: 'FC seuil' },
] as const satisfies readonly { value: HrMethod; label: string }[];

const METHOD_NOTE: Record<HrMethod, string> = {
  max: 'Le modèle des montres Garmin et Polar : un pourcentage de ta FC max.',
  reserve:
    'Karvonen : un pourcentage de l’écart entre repos et max, ajouté à ta FC de repos. Plus juste si ton repos est bas.',
  threshold:
    'Bornes sur ta FC au seuil lactique : la méthode la plus précise si tu as fait le test.',
};

/** What each zone builds, in a coach's words. */
const ZONE_USE = [
  'Échauffement, retour au calme, footing de récupération.',
  'Sorties longues et base aérobie : l’essentiel du volume.',
  'Allure marathon, tempo soutenu mais contrôlé.',
  'Fractionné long : 3 à 4 × 8 min.',
  'Fractionné court : 30/30, 400 m.',
];

const pct = (n: number) => `${n} %`;
const decimal = (n: number) => String(n / 100).replace('.', ',');

const PROMPT: Record<HrMethod, string> = {
  max: 'Entre ta FC max ou ton âge pour voir tes zones.',
  reserve: 'Entre ta FC max (ou ton âge) et ta FC de repos pour voir tes zones.',
  threshold: 'Entre ta FC seuil pour voir tes zones.',
};

function bpmText({ bpm: [low, high] }: HrRow): string {
  if (low === null) {
    return `moins de ${high}`;
  }
  return high === null ? `plus de ${low}` : `${low} à ${high}`;
}

function pctText({ pct: [from, to] }: HrRow): string {
  if (to === null) {
    return `dès ${pct(from)}`;
  }
  return from === 0 ? `sous ${pct(to)}` : `${pct(from)} à ${pct(to)}`;
}

/** One bound worked out with the person's values. */
function boundLine(zone: HrRow, method: HrMethod, { maxHr, restingHr, lthr }: HrInputs): string {
  const [from] = zone.pct;
  if (method === 'reserve') {
    return `${zone.short} dès ${restingHr} + ${decimal(from)} × (${maxHr} − ${restingHr}) = ${zone.bpm[0]}`;
  }
  return `${zone.short} dès ${decimal(from)} × ${method === 'max' ? maxHr : lthr} = ${zone.bpm[0]}`;
}

function isValid(method: HrMethod, { maxHr, restingHr, lthr }: HrInputs): boolean {
  if (method === 'threshold') {
    return inRange(lthr, LIMITS.lthr) && (!Number.isFinite(maxHr) || maxHr > lthr);
  }
  const maxOk = inRange(maxHr, LIMITS.maxHr);
  return method === 'max'
    ? maxOk
    : maxOk && inRange(restingHr, LIMITS.restingHr) && restingHr < maxHr;
}

function asMethod(text: string): HrMethod {
  return METHODS.some((method) => method.value === text) ? (text as HrMethod) : 'max';
}

export function HrZonesCalculator() {
  const [methodText, setMethod] = useQueryParam('methode');
  const [maxText, setMax] = useQueryParam('fcmax');
  const [ageText, setAge] = useQueryParam('age');
  const [restText, setRest] = useQueryParam('fcrepos');
  const [lthrText, setLthr] = useQueryParam('fcseuil');
  const method = asMethod(methodText);

  const typedMax = parseNumber(maxText);
  const age = parseNumber(ageText);
  const measured = inRange(typedMax, LIMITS.maxHr);
  // The threshold method only closes Z5 on a measured max: an age estimate is too loose for it.
  const estimate = method !== 'threshold' && inRange(age, LIMITS.age) ? estimatedMaxHr(age) : NaN;
  const maxHr = measured ? typedMax : estimate;
  const restingHr = parseNumber(restText);
  const lthr = parseNumber(lthrText);

  const inputs = { maxHr, restingHr, lthr };
  const valid = isValid(method, inputs);
  const zones = valid ? hrZones(method, inputs) : [];
  const maxLabel = `${maxHr}${measured ? '' : ` (estimée, ${age} ans)`}`;
  const rest = method === 'reserve' ? ` et ${restingHr} au repos` : '';
  const caption =
    method === 'threshold'
      ? `Pour une FC seuil de ${lthr}`
      : `Pour une FC max de ${maxLabel}${rest}`;

  return (
    <section aria-label="Calculateur de zones cardiaques" className={TOOL_CARD}>
      <Segmented
        legend="Méthode"
        name="methode"
        options={METHODS}
        value={method}
        onChange={setMethod}
      />
      <p className="text-muted-foreground mt-2 text-xs leading-relaxed">{METHOD_NOTE[method]}</p>

      <div className="mt-6 grid gap-5 sm:grid-cols-3">
        {method === 'threshold' ? (
          <NumberField
            hint="FC moyenne des 20 dernières minutes d’un effort seul de 30 min."
            id="fcseuil"
            label="FC seuil"
            unit="bpm"
            value={lthrText}
            onChange={setLthr}
          />
        ) : null}
        <NumberField
          id="fcmax"
          label="FC max"
          unit="bpm"
          value={maxText}
          hint={
            method === 'threshold'
              ? 'Facultatif : ferme le haut de la zone 5.'
              : 'Mesurée sur un effort maximal, la meilleure valeur.'
          }
          onChange={setMax}
        />
        {method === 'threshold' ? null : (
          <NumberField
            hint="Si tu ne connais pas ta FC max : estimée par Tanaka."
            id="age"
            label="Ou ton âge"
            unit="ans"
            value={ageText}
            onChange={setAge}
          />
        )}
        {method === 'reserve' ? (
          <NumberField
            hint="Le matin au réveil, allongé, sur 3 jours."
            id="fcrepos"
            label="FC de repos"
            unit="bpm"
            value={restText}
            onChange={setRest}
          />
        ) : null}
      </div>

      {valid ? (
        <>
          <ZoneScale
            label="Tes cinq zones, de la plus facile à la plus dure"
            zones={zones.map((zone) => zone.short)}
            edges={[zones[0].bpm[0], ...zones.map((zone) => zone.bpm[1])].map((bpm) =>
              bpm === null ? null : String(bpm),
            )}
          />
          <ResultTable
            caption={caption}
            head={['Zone', 'Battements par minute']}
            rows={zones.map((zone, i) => ({
              name: `${zone.short} · ${zone.name}`,
              detail: [ZONE_USE[i]],
              value: bpmText(zone),
              sub: pctText(zone),
            }))}
          />
          <WorkedCalculation
            lines={zones.slice(1).map((zone) => boundLine(zone, method, inputs))}
            note="Mêmes bornes et mêmes arrondis que l’app SharpIt, qui applique la méthode que tu choisis à chacune de tes séances."
          />
          <CopyResultLink />
        </>
      ) : (
        <p className="text-muted-foreground mt-6 text-sm">{PROMPT[method]}</p>
      )}
    </section>
  );
}

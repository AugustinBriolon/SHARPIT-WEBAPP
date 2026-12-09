'use client';

import { estimatedMaxHr, inRange, karvonenZones, LIMITS } from '@/tools/training-calculators';
import { NumberField, ResultTable, TOOL_CARD } from './tool-parts';
import { parseNumber, useQueryNumber } from './use-query-number';

export function HrZonesCalculator() {
  const [maxText, setMax] = useQueryNumber('fcmax');
  const [ageText, setAge] = useQueryNumber('age');
  const [restText, setRest] = useQueryNumber('fcrepos');
  const typedMax = parseNumber(maxText);
  const age = parseNumber(ageText);
  const measured = inRange(typedMax, LIMITS.maxHr);
  const estimated = inRange(age, LIMITS.age) ? estimatedMaxHr(age) : NaN;
  const maxHr = measured ? typedMax : estimated;
  const rest = parseNumber(restText);
  const valid = inRange(maxHr, LIMITS.maxHr) && inRange(rest, LIMITS.restingHr) && rest < maxHr;
  return (
    <section aria-label="Calculateur" className={TOOL_CARD}>
      <div className="grid gap-6 sm:grid-cols-3">
        <NumberField
          hint="Mesurée, en bpm."
          id="fcmax"
          label="FC max"
          value={maxText}
          onChange={setMax}
        />
        <NumberField
          hint="Si tu ne connais pas ta FC max."
          id="age"
          label="Ou ton âge"
          value={ageText}
          onChange={setAge}
        />
        <NumberField
          hint="Le matin, au calme."
          id="fcrepos"
          label="FC de repos"
          value={restText}
          onChange={setRest}
        />
      </div>
      {valid ? (
        <ResultTable
          caption={`Zones pour ${maxHr} de FC max${measured ? '' : ' estimée'} et ${rest} au repos`}
          head={['Zone', 'Battements par minute']}
          rows={karvonenZones(maxHr, rest).map((zone) => ({
            name: zone.name,
            value: `${zone.bpm[0]} à ${zone.bpm[1]}`,
          }))}
        />
      ) : (
        <p className="text-muted-foreground mt-6 text-sm">
          Entre ta FC max (ou ton âge) et ta FC de repos pour voir tes zones.
        </p>
      )}
    </section>
  );
}

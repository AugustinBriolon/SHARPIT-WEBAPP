'use client';

import { useState } from 'react';
import { easyEffort, inRange, LIMITS } from '@/tools/training-calculators';
import { NumberField, TOOL_CARD } from './tool-parts';
import { parseNumber } from './use-query-param';

const Result = ({ label, value }: { label: string; value: string }) => (
  <div>
    <dt className="text-muted-foreground text-sm">{label}</dt>
    <dd className="text-foreground mt-1 text-xl font-medium tabular-nums">{value}</dd>
  </div>
);

/** The easy pace from VMA and the easy heart rate from max HR, each on its own. */
export function EasyPaceCalculator() {
  const [vmaText, setVma] = useState('');
  const [maxHrText, setMaxHr] = useState('');
  const vma = parseNumber(vmaText);
  const maxHr = parseNumber(maxHrText);
  const effort = easyEffort({
    vma: inRange(vma, LIMITS.vma) ? vma : null,
    maxHr: inRange(maxHr, LIMITS.maxHr) ? maxHr : null,
  });

  return (
    <section aria-label="Calcul de l’endurance fondamentale" className={TOOL_CARD}>
      <div className="grid gap-6 sm:grid-cols-2">
        <NumberField
          hint="Pour ton allure en min/km."
          id="ef-vma"
          label="Ta VMA"
          unit="km/h"
          value={vmaText}
          onChange={setVma}
        />
        <NumberField
          hint="Pour ta fréquence cardiaque à tenir."
          id="ef-fcmax"
          label="Ta FC max"
          unit="bpm"
          value={maxHrText}
          onChange={setMaxHr}
        />
      </div>
      <dl aria-live="polite" className="mt-6 grid gap-6 sm:grid-cols-2">
        <Result label="Allure" value={effort.pace ?? 'Entre ta VMA'} />
        <Result label="Fréquence cardiaque" value={effort.heartRate ?? 'Entre ta FC max'} />
      </dl>
    </section>
  );
}

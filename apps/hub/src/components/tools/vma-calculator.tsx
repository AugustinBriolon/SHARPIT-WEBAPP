'use client';

import { inRange, LIMITS, pacesFromVma, vmaFromSixMinutes } from '@/tools/training-calculators';
import { NumberField, ResultTable, TOOL_CARD } from './tool-parts';
import { parseNumber, useQueryNumber } from './use-query-number';

const kmh = (n: number) => n.toFixed(1).replace('.', ',');

export function VmaCalculator() {
  const [vmaText, setVma] = useQueryNumber('vma');
  const [testText, setTest] = useQueryNumber('test6');
  const test = parseNumber(testText);
  const typed = parseNumber(vmaText);
  const vma = inRange(test, LIMITS.sixMinutes) ? vmaFromSixMinutes(test) : typed;
  const valid = inRange(vma, LIMITS.vma);
  return (
    <section aria-label="Calculateur" className={TOOL_CARD}>
      <div className="grid gap-6 sm:grid-cols-2">
        <NumberField
          hint="En km/h, entre 8 et 26."
          id="vma"
          label="Ta VMA"
          value={vmaText}
          onChange={setVma}
        />
        <NumberField
          hint="Ou la distance de ton test de 6 minutes, en mètres."
          id="test6"
          label="Test de 6 minutes"
          value={testText}
          onChange={setTest}
        />
      </div>
      {valid ? (
        <ResultTable
          caption={`Allures pour une VMA de ${kmh(vma)} km/h (estimations)`}
          head={['Intensité', 'Allure']}
          rows={pacesFromVma(vma).map((row) => ({
            name: row.name,
            value: `${row.pace[0].replace(' /km', '')} à ${row.pace[1]}`,
          }))}
        />
      ) : (
        <p className="text-muted-foreground mt-6 text-sm">
          Entre ta VMA ou la distance de ton test pour voir tes allures.
        </p>
      )}
    </section>
  );
}

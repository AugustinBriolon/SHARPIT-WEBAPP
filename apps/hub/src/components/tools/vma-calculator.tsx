'use client';

import {
  inRange,
  LIMITS,
  pacesFromVma,
  paceSecondsPerKm,
  formatPace,
  vmaFromSixMinutes,
} from '@/tools/training-calculators';
import {
  CopyResultLink,
  NumberField,
  ResultTable,
  Segmented,
  TOOL_CARD,
  WorkedCalculation,
} from './tool-parts';
import { parseNumber, useQueryParam } from './use-query-param';

type Source = 'vma' | 'test';

const SOURCES = [
  { value: 'vma', label: 'Je connais ma VMA' },
  { value: 'test', label: 'Test de 6 minutes' },
] as const satisfies readonly { value: Source; label: string }[];

const kmh = (n: number) => n.toFixed(1).replace('.', ',');
const share = (n: number) => `${Math.round(n * 100)} %`;
const short = (pace: string) => pace.replace(' /km', '');

export function VmaCalculator() {
  const [sourceText, setSource] = useQueryParam('source');
  const [vmaText, setVma] = useQueryParam('vma');
  const [testText, setTest] = useQueryParam('test6');
  const source: Source = sourceText === 'test' ? 'test' : 'vma';
  const test = parseNumber(testText);
  const vma = source === 'test' ? vmaFromSixMinutes(test) : parseNumber(vmaText);
  const valid = source === 'test' ? inRange(test, LIMITS.sixMinutes) : inRange(vma, LIMITS.vma);
  const rows = valid ? pacesFromVma(vma) : [];

  return (
    <section aria-label="Calculateur d’allures" className={TOOL_CARD}>
      <Segmented
        legend="Point de départ"
        name="source"
        options={SOURCES}
        value={source}
        onChange={setSource}
      />
      <div className="mt-6 max-w-sm">
        {source === 'vma' ? (
          <NumberField
            hint="Issue d’un test sur piste (VAMEVAL, 6 minutes, 5 minutes)."
            id="vma"
            label="Ta VMA"
            unit="km/h"
            value={vmaText}
            onChange={setVma}
          />
        ) : (
          <NumberField
            hint="Après 15 min d’échauffement, cours 6 minutes le plus loin possible sur piste, à allure régulière. Note la distance."
            id="test6"
            label="Distance parcourue"
            unit="m"
            value={testText}
            onChange={setTest}
          />
        )}
      </div>

      {valid ? (
        <>
          <ResultTable
            caption={`Pour une VMA de ${kmh(vma)} km/h${source === 'test' ? ` (${test.toLocaleString('fr-FR')} m en 6 min)` : ''}`}
            head={['Intensité', 'Allure']}
            rows={rows.map((row) => ({
              name: row.name,
              detail: [
                `${share(row.share[0])} à ${share(row.share[1])} de VMA · ${kmh(row.kmh[0])} à ${kmh(row.kmh[1])} km/h`,
                ...row.splits.map(
                  (split) =>
                    `${split.metres.toLocaleString('fr-FR')} m en ${split.time[0]} à ${split.time[1]}`,
                ),
              ],
              value: `${short(row.pace[0])} à ${row.pace[1]}`,
            }))}
          />
          <WorkedCalculation
            note={`Une allure, c’est 60 minutes divisées par la vitesse : ${formatPace(paceSecondsPerKm(vma))} à 100 % de VMA. Les temps de passage suivent la même vitesse sur la distance du fractionné.`}
            lines={[
              ...(source === 'test' ? [`VMA = ${test} m ÷ 100 = ${kmh(vma)} km/h`] : []),
              ...rows.map((row) => {
                const speed = vma * row.share[0];
                return `${short(row.pace[0])} /km = 60 ÷ (${kmh(vma)} × ${String(row.share[0]).replace('.', ',')}) = 60 ÷ ${kmh(speed)} km/h`;
              }),
            ]}
          />
          <CopyResultLink />
        </>
      ) : (
        <p className="text-muted-foreground mt-6 text-sm">
          {source === 'test'
            ? 'Entre la distance de ton test, entre 800 et 2 600 m, pour voir tes allures.'
            : 'Entre ta VMA, entre 8 et 26 km/h, pour voir tes allures.'}
        </p>
      )}
    </section>
  );
}

'use client';

import {
  formatPace,
  formatRaceTime,
  parseDuration,
  plausibleRace,
  type PredictionConfidence,
  predictRaces,
  RACE_DISTANCES,
  RIEGEL_EXPONENT,
} from '@/tools/training-calculators';
import {
  CopyResultLink,
  NumberField,
  ResultTable,
  Segmented,
  TOOL_CARD,
  WorkedCalculation,
} from './tool-parts';
import { useQueryParam } from './use-query-param';

type DistanceKey = (typeof RACE_DISTANCES)[number]['value'];

const CONFIDENCE: Record<PredictionConfidence, string> = {
  high: 'Distance proche : estimation fiable',
  medium: 'Plus loin de ta course : à confirmer',
  low: 'Très loin de ta course : ordre de grandeur',
};

const exponent = String(RIEGEL_EXPONENT).replace('.', ',');
const km = (metres: number) => (metres / 1000).toLocaleString('fr-FR');

function asDistance(text: string) {
  return RACE_DISTANCES.find((distance) => distance.value === text) ?? RACE_DISTANCES[1];
}

export function RacePredictor() {
  const [distanceText, setDistance] = useQueryParam('course');
  const [timeText, setTime] = useQueryParam('temps');
  const distance = asDistance(distanceText);
  const seconds = parseDuration(timeText);
  const valid = Number.isFinite(seconds) && plausibleRace(distance.metres, seconds);
  const races = valid ? predictRaces(distance.metres, seconds) : [];

  return (
    <section aria-label="Prédicteur de temps de course" className={TOOL_CARD}>
      <Segmented
        legend="Ta course de référence"
        name="course"
        options={RACE_DISTANCES}
        value={distance.value}
        onChange={(value: DistanceKey) => setDistance(value)}
      />
      <div className="mt-6 max-w-sm">
        <NumberField
          hint="Un chrono récent, couru à fond, sur un parcours plat et mesuré. En h:mm:ss ou mm:ss."
          id="temps"
          inputMode="text"
          label="Ton temps"
          placeholder={distance.metres > 21000 ? '3:45:00' : '45:00'}
          unit=""
          value={timeText}
          onChange={setTime}
        />
      </div>

      {valid ? (
        <>
          <ResultTable
            caption={`À partir de ${distance.label} en ${formatRaceTime(seconds)}`}
            head={['Distance', 'Temps estimé']}
            rows={races.map((race) => ({
              name: race.meters === distance.metres ? `${race.label} · ta course` : race.label,
              detail: [
                race.meters === distance.metres
                  ? 'Le chrono que tu as entré.'
                  : CONFIDENCE[race.confidence],
              ],
              value: formatRaceTime(race.seconds),
              sub: formatPace(race.paceSecPerKm),
            }))}
          />
          <WorkedCalculation
            note="La loi de Riegel suppose une préparation adaptée à chaque distance. Sans sorties longues, le marathon réel est souvent plus lent que l’estimation. C’est le calcul que l’app SharpIt applique à tes meilleurs efforts."
            lines={races
              .filter((race) => race.meters !== distance.metres)
              .map(
                (race) =>
                  `${race.label} = ${formatRaceTime(seconds)} × (${km(race.meters)} ÷ ${km(distance.metres)})^${exponent} = ${formatRaceTime(race.seconds)}`,
              )}
          />
          <CopyResultLink />
        </>
      ) : (
        <p className="text-muted-foreground mt-6 text-sm">
          {timeText.trim() && Number.isFinite(seconds)
            ? `Ce temps ne correspond pas à un ${distance.label.toLowerCase()} couru : vérifie-le.`
            : 'Entre ton temps, par exemple 45:00, pour voir tes estimations.'}
        </p>
      )}
    </section>
  );
}

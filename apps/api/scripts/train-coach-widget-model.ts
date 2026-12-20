/**
 * Trains the coach's card classifier (ADR-220) and writes its weights.
 *
 * A multinomial logistic regression over hashed words and pieces of words, fitted on the labelled
 * questions of `coach-widget-training.json`. No model is called: the labels were written once,
 * offline. The confidence a card needs is then set on the `dev` part of the blind-labelled corpus
 * — the lowest that keeps 98 % of the cards shown right — and the `heldout` part, never used here,
 * is what `coach-widget-plan.eval.test.ts` asserts on.
 *
 * Usage: yarn api tsx scripts/train-coach-widget-model.ts
 */
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  COACH_WIDGET_DIMENSIONS,
  coachWidgetFeatures,
} from '@sharpit/server/lib/coach/chat/widgets/coach-widget-features';
import {
  COACH_WIDGET_LABELS,
  readCoachWidgetModel,
  scoreCoachWidget,
  type CoachWidgetModelFile,
} from '@sharpit/server/lib/coach/chat/widgets/coach-widget-model';

const DATA = path.resolve(
  import.meta.dirname,
  '../../../packages/server/src/lib/coach/chat/widgets/data',
);
const EPOCHS = 60;
const LEARNING_RATE = 0.5;
const L2 = 2e-6;
const PRECISION_FLOOR = 0.98;

type Labelled = { q: string; expected: string };
type CorpusCase = Labelled & { acceptable: string[]; split: string };

/** Seeded, so two runs on the same data write the same weights. */
function shuffled<T>(items: T[], seed: number): T[] {
  let state = seed;
  const next = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
  const out = [...items];
  for (let index = out.length - 1; index > 0; index -= 1) {
    const other = Math.floor(next() * (index + 1));
    [out[index], out[other]] = [out[other]!, out[index]!];
  }
  return out;
}

function train(examples: Labelled[]) {
  const rows = COACH_WIDGET_LABELS.length;
  const weights = new Float64Array(rows * COACH_WIDGET_DIMENSIONS);
  const grads = new Float64Array(rows * COACH_WIDGET_DIMENSIONS).fill(1e-8);
  const bias = new Float64Array(rows);
  const data = examples.map((example) => ({
    ...coachWidgetFeatures(example.q),
    label: COACH_WIDGET_LABELS.indexOf(example.expected as (typeof COACH_WIDGET_LABELS)[number]),
  }));
  for (let epoch = 0; epoch < EPOCHS; epoch += 1) {
    for (const { slots, weight, label } of shuffled(data, epoch + 1)) {
      const scores = Array.from({ length: rows }, (_, row) => {
        let sum = bias[row]!;
        for (const index of slots) {
          sum += weights[row * COACH_WIDGET_DIMENSIONS + index]! * weight;
        }
        return sum;
      });
      const top = Math.max(...scores);
      const exps = scores.map((score) => Math.exp(score - top));
      const total = exps.reduce((a, b) => a + b, 0);
      for (let row = 0; row < rows; row += 1) {
        const error = exps[row]! / total - (row === label ? 1 : 0);
        bias[row]! -= 0.05 * error;
        for (const index of slots) {
          const at = row * COACH_WIDGET_DIMENSIONS + index;
          const gradient = error * weight + L2 * weights[at]!;
          grads[at]! += gradient * gradient;
          weights[at]! -= (LEARNING_RATE * gradient) / Math.sqrt(grads[at]!);
        }
      }
    }
  }
  return { weights, bias };
}

function quantised(trained: ReturnType<typeof train>, threshold: number): CoachWidgetModelFile {
  const peak = trained.weights.reduce((max, value) => Math.max(max, Math.abs(value)), 0);
  const scale = peak / 127;
  const bytes = Int8Array.from(trained.weights, (value) => Math.round(value / scale));
  return {
    version: 1,
    dimensions: COACH_WIDGET_DIMENSIONS,
    labels: COACH_WIDGET_LABELS,
    threshold,
    scale,
    bias: Array.from(trained.bias, (value) => Number(value.toFixed(4))),
    weights: Buffer.from(bytes.buffer).toString('base64'),
  };
}

/** Precision and recall of the cards a threshold lets through. */
function measure(file: CoachWidgetModelFile, cases: CorpusCase[], threshold: number) {
  const model = readCoachWidgetModel(file);
  let shown = 0;
  let right = 0;
  let wanted = 0;
  let found = 0;
  for (const item of cases) {
    const { label, confidence } = scoreCoachWidget(model, item.q);
    const card = label !== 'none' && confidence >= threshold ? label : 'none';
    if (item.expected !== 'none') {
      wanted += 1;
      found += card === item.expected ? 1 : 0;
    }
    if (card !== 'none') {
      shown += 1;
      right += card === item.expected || item.acceptable.includes(card) ? 1 : 0;
    }
  }
  return { precision: shown ? right / shown : 1, recall: found / wanted, shown };
}

async function main() {
  const training = JSON.parse(
    await readFile(path.join(DATA, 'coach-widget-training.json'), 'utf8'),
  ) as Labelled[];
  const corpus = JSON.parse(
    await readFile(path.join(DATA, 'coach-widget-corpus.json'), 'utf8'),
  ) as CorpusCase[];
  const dev = corpus.filter((item) => item.split === 'dev');
  const trained = train(training);
  const draft = quantised(trained, 0.5);
  // The lowest confidence that keeps the cards shown right on dev: every point lower shows more.
  let threshold = 0.99;
  for (let candidate = 0.4; candidate <= 0.99; candidate += 0.01) {
    if (measure(draft, dev, candidate).precision >= PRECISION_FLOOR) {
      threshold = Number(candidate.toFixed(2));
      break;
    }
  }
  const file = { ...draft, threshold };
  await writeFile(path.join(DATA, 'coach-widget-model.json'), `${JSON.stringify(file)}\n`);
  const onDev = measure(file, dev, threshold);
  console.info(
    `trained on ${training.length} questions · threshold ${threshold} · dev precision ${(onDev.precision * 100).toFixed(1)} % · recall ${(onDev.recall * 100).toFixed(1)} % · ${onDev.shown} cards on ${dev.length}`,
  );
  for (const candidate of [0.4, 0.5, 0.6, 0.7, 0.8, 0.9]) {
    const at = measure(file, dev, candidate);
    console.info(
      `  at ${candidate}: precision ${(at.precision * 100).toFixed(1)} % · recall ${(at.recall * 100).toFixed(1)} %`,
    );
  }
}

void main();

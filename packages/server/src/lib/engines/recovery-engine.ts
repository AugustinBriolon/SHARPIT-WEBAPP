/**
 * RECOVERY INTELLIGENCE — Singleton
 *
 * Wires the production infrastructure to the Recovery Inference Orchestrator.
 * All production dependencies are injected here.
 *
 * Usage:
 *   import { recoveryEngine } from '@sharpit/server/lib/engines/recovery-engine'
 *   const result = await recoveryEngine.run(athleteId, trainingDayId)
 */

import { RecoveryInferenceOrchestrator } from '@sharpit/core/inference/orchestrator';
import type { WearableEnergySignals } from '@sharpit/core/inference/recovery/types';
import { PrismaDigitalTwinRepository } from '@sharpit/server/infrastructure/digital-twin/prisma-digital-twin-repository';
import { PrismaDecisionRecordRepository } from '@sharpit/server/infrastructure/inference/prisma-decision-record-repository';
import { featureEngine } from '@sharpit/server/lib/engines/feature-engine';
import { loadDayBatteryPeak } from '@sharpit/server/lib/body/day-heart';
import { prisma } from '@sharpit/db/client';

/** Legacy DailyHealth bridge. */
async function loadWearableEnergySignals(
  athleteId: string,
  trainingDayId: string,
): Promise<WearableEnergySignals | null> {
  const [health, batteryPeak] = await Promise.all([
    prisma.dailyHealth.findUnique({
      where: {
        athleteId_date: { athleteId, date: new Date(`${trainingDayId}T00:00:00.000Z`) },
      },
      select: { stress: true, bodyBattery: true },
    }),
    // A missing curve only costs its nuance, never the reading.
    loadDayBatteryPeak(athleteId, trainingDayId).catch(() => null),
  ]);
  if (
    !health ||
    ((health.stress === undefined || health.stress === null) &&
      (health.bodyBattery === undefined || health.bodyBattery === null))
  ) {
    return null;
  }
  return {
    stress: health.stress,
    // The day's last level would lower the morning's readiness as the evening empties it.
    bodyBattery: batteryPeak ?? health.bodyBattery,
  };
}

function createRecoveryEngine(): RecoveryInferenceOrchestrator {
  const digitalTwinRepo = new PrismaDigitalTwinRepository(prisma);
  const decisionRecordRepo = new PrismaDecisionRecordRepository(prisma);

  return new RecoveryInferenceOrchestrator({
    featureEngine,
    digitalTwinRepo,
    decisionRecordRepo,
    getWearableEnergySignals: loadWearableEnergySignals,
  });
}

let _recoveryEngine: RecoveryInferenceOrchestrator | null = null;

export function getRecoveryEngine(): RecoveryInferenceOrchestrator {
  if (!_recoveryEngine) {
    _recoveryEngine = createRecoveryEngine();
  }
  return _recoveryEngine;
}

// Named export for convenience
export const recoveryEngine = {
  run: (athleteId: string, trainingDayId: string) =>
    getRecoveryEngine().run(athleteId, trainingDayId),
  getLatest: (athleteId: string, trainingDayId: string) =>
    getRecoveryEngine().getLatest(athleteId, trainingDayId),
};

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentAthleteId } from '@sharpit/server/lib/auth/current-athlete';
import {
  DATA_CLASSES,
  visibleProvidersForClass,
  type DataClassId,
} from '@sharpit/app/lib/integrations/provider-catalog';
import type { IntegrationId } from '@sharpit/app/lib/integrations/shared/client-sync';
import { catalogIntegrationIds } from '@sharpit/app/lib/integrations/source-prefs';
import {
  disableProviderForClass,
  enableProviderForClass,
  setOrderForClass,
  setPrimaryForClass,
  type IntegrationSourcePrefs,
} from '@sharpit/app/lib/integrations/source-prefs';
import {
  loadConnectedIntegrationIds,
  loadResolvedSourcePrefs,
  persistSourcePrefsMutation,
} from '@sharpit/server/lib/integrations/source-prefs-store';

const dataClassSchema = z.enum(DATA_CLASSES.map((c) => c.id) as [DataClassId, ...DataClassId[]]);

const integrationIdSchema = z.enum(catalogIntegrationIds() as [IntegrationId, ...IntegrationId[]]);

const patchSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('enable'),
    dataClass: dataClassSchema,
    provider: integrationIdSchema,
  }),
  z.object({
    action: z.literal('disable'),
    dataClass: dataClassSchema,
    provider: integrationIdSchema,
  }),
  z.object({
    action: z.literal('setPrimary'),
    dataClass: dataClassSchema,
    provider: integrationIdSchema,
  }),
  z.object({
    action: z.literal('setOrder'),
    dataClass: dataClassSchema,
    order: z.array(integrationIdSchema).max(catalogIntegrationIds().length),
  }),
]);

/** Each class and the providers that can feed it, so a client lists them without its own copy. */
function sourceClasses() {
  return DATA_CLASSES.map((classDef) => ({
    id: classDef.id,
    label: classDef.label,
    description: classDef.description,
    providers: visibleProvidersForClass(classDef.id).map((provider) => ({
      id: provider.integrationId,
      name: provider.name,
    })),
  }));
}

export async function GET() {
  try {
    const athleteId = await getCurrentAthleteId();
    const [prefs, connected] = await Promise.all([
      loadResolvedSourcePrefs(athleteId),
      loadConnectedIntegrationIds(athleteId),
    ]);
    return NextResponse.json({ prefs, connected, classes: sourceClasses() });
  } catch (error) {
    console.error('[source-prefs GET]', error);
    return NextResponse.json({ error: 'Impossible de charger les préférences' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Corps de requête JSON invalide' }, { status: 400 });
  }

  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Données invalides' }, { status: 400 });
  }

  try {
    const athleteId = await getCurrentAthleteId();
    const connected = await loadConnectedIntegrationIds(athleteId);
    const change = parsed.data;
    const asked = change.action === 'setOrder' ? change.order : [change.provider];

    if (change.action !== 'disable' && asked.some((id) => !connected.includes(id))) {
      return NextResponse.json(
        { error: 'Connecte d’abord ce compte avant de l’activer pour cette classe' },
        { status: 400 },
      );
    }

    const prefs = await persistSourcePrefsMutation(athleteId, (current) => {
      switch (change.action) {
        case 'enable':
          return enableProviderForClass(current, change.dataClass, change.provider);
        case 'disable':
          return disableProviderForClass(current, change.dataClass, change.provider);
        case 'setPrimary':
          return setPrimaryForClass(current, change.dataClass, change.provider);
        case 'setOrder':
          return setOrderForClass(current, change.dataClass, change.order);
        default:
          return current;
      }
    });

    return NextResponse.json({ prefs } satisfies { prefs: IntegrationSourcePrefs });
  } catch (error) {
    console.error('[source-prefs PATCH]', error);
    return NextResponse.json(
      { error: 'Impossible de mettre à jour les préférences' },
      { status: 500 },
    );
  }
}

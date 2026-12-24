import {
  LANDING_GATE_RULE_COUNT as RULES,
  LANDING_LINKS,
} from '@sharpit/app/lib/landing/landing-copy';
import type { CompetitorData } from '../seo-competitors';
import type { PillarData } from '../seo-pillars';
import type { RoundupData } from '../seo-roundups';

// English pages mirror French ones fact for fact; product actions use the app's English labels
// (« Catch up on my week », « Key session », « Lighten »). Prices stay in euros, as the store shows.
const DATE = '2026-12-24';
const PRICE = '€12.99 a month or €99.99 a year';
const WATCH =
  'You need a source of workouts: Apple Watch (through Apple Health), Garmin or Strava. For morning measurements: Apple Health, Garmin or Withings.';
const PRICE_ANSWER = `Free for your data and workouts, with one week written by the coach every 30 days. SharpIt Pro for the coach and the plan that repairs itself: ${PRICE}, no commitment.`;

export type EnPage<T> = T & { frPath: string };

/** The landing's example morning, in the app's English (« Lighten », « Keep the plan »). */
export const EN_MORNING = {
  title: 'One decision every morning',
  lead: 'A verdict, three reasons at most, and its confidence level.',
  example: {
    caption: 'Example · Tuesday, 07:02',
    verdict: 'Easy session today, save your legs for Thursday',
    evidence: [
      'Load over the last 7 days 18 % above your usual',
      'Key session on Thursday: bike threshold, 3 × 12 min',
      'Left calf returning: no hills today',
    ],
    sessionLabel: 'Today’s session',
    planned: '8 × 400 m',
    proposed: '45 min easy run',
    confidenceLabel: 'Confidence',
    confidence: 'Medium · 0.68',
    confidenceValue: 0.68,
    accept: 'Lighten',
    keep: 'Keep the plan',
    accepted: 'Session lightened. Thursday stays your key session.',
    kept: 'Plan kept. SharpIt will remember.',
    undo: 'Undo',
  },
};

export const EN_ABOUT = {
  path: '/en',
  frPath: '/a-propos',
  updatedAt: DATE,
  metaTitle: 'SharpIt, the AI endurance coach for iPhone',
  metaDescription:
    'SharpIt is an iPhone app that coaches triathlon, running, cycling and swimming with AI: who makes it, what it does, what it costs.',
  h1: 'SharpIt, the AI endurance coach for iPhone',
  lead: 'SharpIt is an iPhone app that coaches triathlon, running, cycling and swimming with AI. It builds your week towards your race, reads it again every morning with what your watch measured, and repairs the plan when a session is missed.',
  facts: [
    { label: 'What it is', value: 'An AI endurance coaching app' },
    { label: 'Sports', value: 'Triathlon, running, cycling, swimming and strength' },
    { label: 'Platform', value: 'iPhone and iPad, on the App Store. No Android app.' },
    { label: 'Availability', value: 'Public release on the App Store, not a beta.' },
    { label: 'Languages', value: 'App in English and French. This site is mostly in French.' },
    {
      label: 'Connected sources',
      value: 'Garmin, Strava, Apple Health, Withings and Google Calendar',
    },
    {
      label: 'Price',
      value: `Free for your data, with one week written by the coach every 30 days. SharpIt Pro: ${PRICE}.`,
    },
    {
      label: 'Plan checks',
      value: `${RULES} fixed rules check every session before it enters your plan.`,
    },
    { label: 'Data', value: 'On servers in Europe, never in iCloud.' },
    { label: 'Website', value: 'sharpit.app' },
  ],
  sections: [
    {
      title: 'What SharpIt does',
      body: `Every morning, SharpIt reads your night, your recent load and your planned session, then gives you a decision: keep the session or lighten it, with three reasons at most and a confidence level. When a session is missed, it offers to rearrange the rest of your week. Before entering your plan, every session passes ${RULES} fixed rules. Nothing changes without your consent.`,
    },
    {
      title: 'Who it is for',
      body: 'For the triathlete or runner preparing a race with a busy week, who wants to know why the plan changes. SharpIt is a training aid, not a medical device.',
    },
    {
      title: 'Not to be confused with',
      body: 'Other services carry a similar name: a construction freelance platform, a monitoring extension, IT firms. SharpIt, the endurance coach, has no link with them. Its only website is sharpit.app and its only app is the one on the App Store.',
    },
  ],
  links: [
    { label: 'SharpIt on the App Store', href: LANDING_LINKS.download },
    { label: 'Instagram', href: LANDING_LINKS.instagram },
    { label: 'X', href: LANDING_LINKS.x },
  ],
};

export const EN_PILLARS: Record<string, EnPage<PillarData>> = {
  'triathlon-coach': {
    slug: 'triathlon-coach',
    frPath: '/coach-triathlon',
    updatedAt: DATE,
    sport: 'Triathlon',
    metaTitle: 'Online triathlon coach: the app that repairs your plan',
    metaDescription:
      'SharpIt is an AI triathlon coach for iPhone: a swim, bike and run plan built towards your sprint, olympic, 70.3 or Ironman, read every morning and repaired when a session is missed.',
    h1: 'Online triathlon coach: a plan that follows your life, not the other way round',
    tagline:
      'Sprint, olympic, 70.3 or Ironman: three sports, one plan, one decision every morning.',
    directAnswer: `SharpIt is an AI triathlon coaching app for iPhone. You enter your race (sprint, olympic, 70.3 or Ironman), your free days and your equipment. The coach builds your week of swimming, cycling, running and strength, with two or three key sessions. Every morning, it reads your night and your load, and offers to keep or lighten the day's session. When a session is missed, it repairs the rest of your week. ${RULES} fixed rules check every session before it enters your plan.`,
    calloutText:
      'A bike-to-run brick is planned, shown and reviewed as one session, transition included.',
    blocks: [
      {
        title: 'Built towards your race',
        body: 'Your race has a date, a place and a format: sprint, olympic, 70.3 or Ironman, with a time goal if you want one. The plan moves towards it and nothing is planned after it. Moving the date keeps the plan built towards it.',
      },
      {
        title: 'Three sports, one load',
        body: 'Swimming, cycling and running count in the same weekly load. Two to three hard sessions at most, 24 hours apart, and two strength sessions to protect your tendons. Only the sports you practise enter the plan.',
      },
      {
        title: 'Bricks treated as one session',
        body: 'A bike-to-run brick is a single plan entry, with both parts and the transition. Once done, you rate your effort once for the whole.',
      },
      {
        title: 'The plan repairs itself when life gets in the way',
        body: 'A key session missed in the last seven days shows « Catch up on my week ». The coach offers to rearrange the rest of your week, the guardrails check it, and you accept or refuse each change.',
      },
    ],
    rows: [
      {
        topic: 'Missed session',
        fixedPlan: 'Up to you, often by doubling the next day',
        sharpit: 'The rest of the week is repaired, key sessions kept',
      },
      {
        topic: 'Bad night',
        fixedPlan: 'The planned session stays the same',
        sharpit: 'Morning proposal: lighten or keep the session',
      },
      {
        topic: 'Bike-to-run brick',
        fixedPlan: 'Two separate sessions',
        sharpit: 'One session, transition included',
      },
      {
        topic: 'Plan safety',
        fixedPlan: 'Written once',
        sharpit: `${RULES} fixed rules check every session`,
      },
      {
        topic: 'Final say',
        fixedPlan: 'Follow it or drop it',
        sharpit: 'Nothing changes without your consent',
      },
    ],
    faq: [
      {
        question: 'Which triathlon distances does SharpIt prepare?',
        answer:
          'Sprint, olympic, 70.3 and Ironman. You create your race in your goals with its date, place and format, and you can add a time goal.',
      },
      { question: 'Do I need a watch?', answer: WATCH },
      {
        question: 'Does SharpIt replace a human triathlon coach?',
        answer:
          'SharpIt plans and adjusts from your data, and leaves you the final say. A human coach can work alongside: nothing changes without your consent.',
      },
      { question: 'How much does it cost?', answer: PRICE_ANSWER },
    ],
    related: [
      { label: 'The best AI triathlon coach apps', href: '/en/best-ai-triathlon-coach-apps' },
      { label: 'TriDot alternative', href: '/en/alternatives/tridot' },
      { label: 'TrainingPeaks alternative', href: '/en/alternatives/trainingpeaks' },
      { label: 'Online running coach', href: '/en/running-coach' },
    ],
  },
  'running-coach': {
    slug: 'running-coach',
    frPath: '/coach-running',
    updatedAt: DATE,
    sport: 'Running',
    metaTitle: 'Online running coach: a running plan that adapts',
    metaDescription:
      'SharpIt is an AI running coach for iPhone: a plan towards your 10K, half or marathon, read every morning with your watch and repaired when you miss a session.',
    h1: 'Online running coach: your running plan, read again every morning',
    tagline: 'From 10K to marathon, a plan that knows your night, your load and your calendar.',
    directAnswer: `SharpIt is an AI running coaching app for iPhone. You set your race and your time goal, and the coach builds your week with two or three key sessions: intervals, threshold or long run. Every morning, it reads your night, your recent load and your planned session, then offers to keep or lighten it, with three reasons at most. If you miss a session, it repairs the rest of your week without doubling the next day. ${RULES} fixed rules check every session.`,
    calloutText:
      'Missing an easy run changes almost nothing. Missing a key session does: SharpIt focuses on those.',
    blocks: [
      {
        title: 'Two or three key sessions a week',
        body: 'The race, the hard sessions and the long run are marked « Key ». The others are a bonus: miss them and the plan holds.',
      },
      {
        title: 'One decision every morning',
        body: "As soon as your night is read, SharpIt can propose to adjust the day's session. It shows what changes, why, and the original plan alongside. Caution wins when a signal calls for it.",
      },
      {
        title: 'Compared with you, not with an average',
        body: "Your morning measurements are compared with your last fourteen days. A gap under 5 % is noise; beyond that, it is read and carried into the day's decision.",
      },
      {
        title: 'Progress without injury',
        body: 'A sustainable weekly load, hard sessions 24 hours apart, a returning area brought back in steps: the guardrails refuse a session too hard for your week.',
      },
    ],
    rows: [
      {
        topic: 'Missed session',
        fixedPlan: 'Miles to make up',
        sharpit: 'Week repaired, nothing to make up out of pride',
      },
      {
        topic: 'Morning fatigue',
        fixedPlan: 'Invisible to the plan',
        sharpit: 'Read from your night and check-in',
      },
      {
        topic: 'Paces',
        fixedPlan: 'Set at the start',
        sharpit: 'Read again with what your watch measures',
      },
      {
        topic: 'Explanation',
        fixedPlan: 'None',
        sharpit: 'Three reasons at most and a confidence level',
      },
    ],
    faq: [
      {
        question: 'For which distances?',
        answer:
          'For any race you create in your goals, with its date and a time goal if you want: 10K, half marathon, marathon or trail.',
      },
      { question: 'Do I need a watch?', answer: WATCH },
      {
        question: 'Why not a plan made with ChatGPT?',
        answer: `A plan written once sees neither your night nor your missed session. SharpIt reads your week again every morning with what your watch measured, and ${RULES} fixed rules check every session before it enters your plan.`,
      },
      { question: 'How much does it cost?', answer: PRICE_ANSWER },
    ],
    related: [
      { label: 'Online triathlon coach', href: '/en/triathlon-coach' },
      { label: 'Online cycling coach', href: '/en/cycling-coach' },
      { label: 'About SharpIt', href: '/en' },
    ],
  },
  'cycling-coach': {
    slug: 'cycling-coach',
    frPath: '/coach-velo',
    updatedAt: DATE,
    sport: 'Cycling',
    metaTitle: 'Online cycling coach: a cycling plan that adapts',
    metaDescription:
      'SharpIt is an AI cycling coach for iPhone: a plan towards your sportive or triathlon, read every morning with your measurements and repaired when a ride is missed.',
    h1: 'Online cycling coach: a cycling plan that follows your week',
    tagline:
      'Long rides, threshold, indoor sessions: a plan that knows what your night and calendar allow.',
    directAnswer: `SharpIt is an AI cycling coaching app for iPhone. The coach builds your week towards your goal from your free days and equipment, and marks two or three key sessions such as threshold or the long ride. Your rides arrive through Garmin, Strava or Apple Health and are matched with the plan. Every morning, it offers to keep or lighten the day's session from your night and load, and repairs the week when a ride is missed. ${RULES} fixed rules check every session.`,
    calloutText: 'Indoor rides recorded on Strava arrive like any other and count in your load.',
    blocks: [
      {
        title: 'Your rides matched with the plan',
        body: 'Each completed ride is linked to the planned session. Its page shows the map, the curves, how closely you followed the plan and the session analysis.',
      },
      {
        title: 'Your power curve and records',
        body: 'Your best efforts are kept by category, with their age. In expert reading, your power curve reads duration by duration.',
      },
      {
        title: 'A week that respects your calendar',
        body: 'The plan follows the days and hours you declared, keeps short days for short sessions, and avoids clashes with your Google or Apple calendar.',
      },
      {
        title: 'Without known thresholds, it asks you',
        body: 'Until your thresholds are known, a session that depends on them waits for your confirmation instead of being placed blind.',
      },
    ],
    rows: [
      {
        topic: 'Cancelled ride',
        fixedPlan: 'Lost or doubled',
        sharpit: 'Week repaired, key sessions kept',
      },
      {
        topic: 'Load',
        fixedPlan: 'Estimated at the start',
        sharpit: 'Read again from your real rides',
      },
      {
        topic: 'Calendar',
        fixedPlan: 'Ignored',
        sharpit: 'Days, hours and clashes taken into account',
      },
    ],
    faq: [
      {
        question: 'Does SharpIt read my Zwift rides?',
        answer:
          'Yes, when they reach Strava: the ride is imported like any other and counts in your load.',
      },
      { question: 'Do I need a power meter?', answer: WATCH },
      { question: 'How much does it cost?', answer: PRICE_ANSWER },
    ],
    related: [
      { label: 'Online triathlon coach', href: '/en/triathlon-coach' },
      { label: 'Online running coach', href: '/en/running-coach' },
      { label: 'About SharpIt', href: '/en' },
    ],
  },
};

export const EN_COMPETITORS: Record<string, EnPage<CompetitorData>> = {
  trainingpeaks: {
    slug: 'trainingpeaks',
    frPath: '/alternatives/trainingpeaks',
    updatedAt: DATE,
    name: 'TrainingPeaks',
    metaTitle: 'TrainingPeaks alternative: a plan that repairs itself without a coach',
    metaDescription:
      'TrainingPeaks shines when a human coach adjusts your plan. Without a coach, SharpIt repairs your week when a session is missed and reads your form every morning.',
    h1: 'TrainingPeaks alternative: your plan repairs itself, even without a coach',
    tagline: 'For the triathlete who trains alone and whose week keeps moving.',
    directAnswer: `TrainingPeaks is the reference tool for athletes followed by a human coach: the coach adjusts the plan, and catalogue plans are sold separately. Without a coach, a missed session is moved by hand. SharpIt does that work for you: every morning it reads your night and load and offers to keep or lighten the session; when a session is missed, it repairs the rest of your week. ${RULES} fixed rules check every session.`,
    honestCompetitorStrengths: [
      'The working platform of many endurance coaches, with very complete load tracking.',
      'A large catalogue of plans written by coaches, for every distance.',
      'Coached offers that include plan adjustments every month.',
    ],
    sharpitSolution: `SharpIt does not wait for a coach to come back: in the morning, a proposal to lighten or keep the session, with its reasons; after a missed key session, « Catch up on my week » (SharpIt Pro) repairs the rest, checked by ${RULES} rules.`,
    comparisonRows: [
      {
        feature: 'Plan adjustment',
        sharpit: 'Proposed by the AI coach, approved by you',
        competitor: 'Made by your human coach, depending on the offer',
        winner: 'draw',
      },
      {
        feature: 'Missed session without a coach',
        sharpit: '« Catch up on my week », in one tap (Pro)',
        competitor: 'Moved by hand',
        winner: 'sharpit',
      },
      {
        feature: 'Training plans',
        sharpit: 'Built towards your race, included in Pro',
        competitor: 'Catalogue of plans sold separately',
        winner: 'draw',
      },
      {
        feature: 'Human coach',
        sharpit: 'No, but a coach can work alongside',
        competitor: 'Coached offers available',
        winner: 'competitor',
      },
      {
        feature: 'Athlete subscription',
        sharpit: PRICE,
        competitor: 'Premium at $19.95 a month or $134.99 a year (pricing page, 9 December 2026)',
        winner: 'draw',
      },
    ],
    faq: [
      {
        question: 'Can I keep TrainingPeaks and use SharpIt?',
        answer:
          'Yes. If a human coach follows you on TrainingPeaks, SharpIt reads your workouts and form from your watch alongside, and nothing changes in your SharpIt plan without your consent.',
      },
      {
        question: 'Who should stay on TrainingPeaks?',
        answer:
          'The athlete who works with a human coach on that platform: that is where the coach plans and adjusts.',
      },
    ],
  },
  tridot: {
    slug: 'tridot',
    frPath: '/alternatives/tridot',
    updatedAt: DATE,
    name: 'TriDot',
    metaTitle: 'TriDot alternative: an AI triathlon coach that explains itself',
    metaDescription:
      'TriDot optimises your triathlon with lots of data. SharpIt, on iPhone, reads your form every morning, explains each decision and repairs your week when a session is missed.',
    h1: 'TriDot alternative: an AI triathlon coach that explains itself and leaves you the final say',
    tagline: 'A data-driven plan, built for the amateur triathlete with a busy week.',
    directAnswer: `TriDot is an AI triathlon training platform that adjusts intensities to your environment (heat, humidity, altitude), with plans from €14.99 to €89 a month and an offer with a human coach. SharpIt targets the same amateur triathlete: every morning, a decision on the day's session with its reasons, a week repaired when a session is missed, and ${RULES} fixed rules checking every session. Nothing changes without your consent.`,
    honestCompetitorStrengths: [
      'A platform built for triathlon first, from sprint to long distances.',
      'Intensities adjusted for temperature, humidity and altitude.',
      'A plan with a dedicated coach for those who want a human as well as the AI.',
    ],
    sharpitSolution: `SharpIt shows why: every proposal comes with three reasons at most and a confidence level. A key session missed? « Catch up on my week » (Pro) repairs the rest, checked by ${RULES} rules.`,
    comparisonRows: [
      {
        feature: 'Environment',
        sharpit: "Outdoor conditions read in the day's decision",
        competitor: 'Intensities normalised for heat, humidity and altitude',
        winner: 'competitor',
      },
      {
        feature: 'Explained morning decision',
        sharpit: 'Three reasons at most and a confidence level',
        competitor: 'Next sessions adapt automatically',
        winner: 'draw',
      },
      {
        feature: 'Platforms',
        sharpit: 'iPhone and iPad, plus a web logbook',
        competitor: 'iPhone and Android',
        winner: 'competitor',
      },
      {
        feature: 'Price',
        sharpit: PRICE,
        competitor: '€14.99 to €89 a month, €199 with a coach (pricing page, 9 December 2026)',
        winner: 'draw',
      },
    ],
    faq: [
      {
        question: 'Does SharpIt prepare the same distances as TriDot?',
        answer: 'SharpIt prepares sprint, olympic, 70.3 and Ironman, with a time goal if you want.',
      },
      { question: 'Do I need a watch?', answer: WATCH },
      {
        question: 'Who should choose TriDot?',
        answer:
          'The triathlete who wants intensities adjusted for heat and altitude, Android support, or a plan with a human coach.',
      },
    ],
  },
};

export const EN_ROUNDUP: EnPage<RoundupData> = {
  slug: 'best-ai-triathlon-coach-apps',
  frPath: '/comparatifs/meilleures-applications-coach-triathlon-ia',
  updatedAt: DATE,
  metaTitle: 'The 5 best AI triathlon coach apps in 2026',
  metaDescription:
    'A comparison by the SharpIt team, criteria published: SharpIt, TriDot, Humango, Garmin Triathlon Coach, TrainingPeaks. Distances, watches, plan adaptation.',
  h1: 'The 5 best AI triathlon coach apps in 2026',
  tagline:
    'Written by the SharpIt team. We rank ourselves first: here are our criteria, judge for yourself.',
  directAnswer: `In 2026, five apps build a triathlon plan that adapts: SharpIt, TriDot, Humango, Garmin Triathlon Coach and TrainingPeaks. SharpIt (that is us, iPhone, English and French) reads your week every morning, repairs it when a session is missed and checks every session against ${RULES} fixed rules; Pro costs €12.99 a month. TriDot suits the athlete who wants race predictions. Humango covers sprint to full distance with many watches. Garmin Triathlon Coach comes with a compatible Garmin watch, from sprint to half. TrainingPeaks remains the tool for working with a human coach.`,
  selectionCriteria: [
    'Does the plan repair itself after a missed session, and does it ask for your consent?',
    'Reading of morning recovery (sleep, heart rate, HRV).',
    'Bike-to-run bricks planned as a single session.',
    'Distances covered, from sprint to full distance.',
    'Connected watches and sources (Garmin, Apple Watch, Strava).',
    'App language and price clarity.',
  ],
  apps: [
    {
      rank: 1,
      name: 'SharpIt',
      bestFor: 'Triathletes preparing a race with a busy week',
      pricing: `Free (data) · Pro ${PRICE}, no commitment`,
      strengths: [
        'A plan that repairs itself as soon as a session is missed; nothing changes without your consent (Pro).',
        'One decision every morning, three reasons at most and a confidence level.',
        `${RULES} rules checked before every session.`,
        'A bike-to-run brick is planned and reviewed as one session.',
        'Garmin, Apple Health, Strava, Withings and Google Calendar connected. In English and French.',
      ],
      weaknesses: [
        'iPhone and iPad only, no Android app.',
        'AI coach and plan are part of Pro.',
        'Garmin: data arrives from the day you connect, without history.',
        'A young app with a small community.',
      ],
      verdict:
        'For the triathlete whose week often goes off track and who wants to know why the plan changes.',
    },
    {
      rank: 2,
      name: 'TriDot',
      bestFor: 'Triathletes who love numbers and race predictions',
      pricing: 'Paid subscription, several plans including one with a coach (price on their site)',
      strengths: [
        'Claims an engine fed by more than 20 years of athlete data.',
        'Race prediction and pacing (RaceX), session execution score (TrainX).',
        'Zones adjusted for heat, humidity and altitude.',
        'Works with Garmin, Apple Watch, COROS and Wahoo.',
      ],
      weaknesses: [
        'The entry plan covers a sprint or olympic race; other distances need a higher plan.',
      ],
      verdict: 'The choice of the athlete who wants a race strategy in numbers.',
    },
    {
      rank: 3,
      name: 'Humango',
      bestFor: 'Triathletes outside the iPhone, or with Polar, Suunto or COROS',
      pricing: 'Paid subscription (price on their site)',
      strengths: [
        'Plans from sprint to full distance, Xterra included.',
        'The plan adapts after a missed session, illness or fatigue.',
        'Garmin, Apple Health, Strava, Wahoo, Polar, Suunto and COROS connected.',
        'Race-day pacing plan.',
      ],
      weaknesses: ['Paid subscription.'],
      verdict: 'The widest in watches and distances.',
    },
    {
      rank: 4,
      name: 'Garmin Triathlon Coach',
      bestFor: 'Owners of a compatible Garmin watch, from sprint to half',
      pricing: 'Included with a compatible Garmin watch',
      strengths: [
        'Sprint, olympic and half plans, adjusted to your race and measurements.',
        'The plan adjusts when you miss a session.',
        'Sessions sent to the watch, with no other subscription.',
      ],
      weaknesses: [
        'Only for compatible Garmin watches.',
        'Garmin does not list the full distance among its plans.',
      ],
      verdict: 'Enough for a first sprint or half with a recent Garmin.',
    },
    {
      rank: 5,
      name: 'TrainingPeaks',
      bestFor: 'Triathletes followed by a human coach',
      pricing: 'Limited free version, paid Premium, plans sold separately',
      strengths: [
        'A worldwide standard for load analysis (TSS, ATL, CTL).',
        'A platform built for working with a coach.',
      ],
      weaknesses: [
        'Built first for working with a human coach.',
        'Many metrics to learn for an amateur.',
      ],
      verdict: 'The reference for working with a human coach.',
    },
  ],
  faq: [
    {
      question: 'Which triathlon app repairs the plan after a missed session?',
      answer:
        'SharpIt Pro (« Catch up on my week », with your consent), Humango and Garmin Triathlon Coach all say their plan adjusts after a missed session. On TrainingPeaks, your coach or you move the session.',
    },
    {
      question: 'Is there a free AI triathlon coach?',
      answer:
        'Garmin Triathlon Coach comes with a compatible Garmin watch. In SharpIt, the logbook, measurements and the morning proposal are free, with one coach-written week every 30 days; the full plan and the coach are in Pro, at €12.99 a month.',
    },
    {
      question: 'Can an app prepare an Ironman?',
      answer:
        'TriDot and Humango offer plans up to the full distance. SharpIt prepares sprint, olympic, 70.3 and Ironman. Garmin Triathlon Coach lists sprint, olympic and half.',
    },
  ],
};

/** Every English page with its French twin: the hreflang pairs, the sitemap and the footer. */
export const EN_PAGES: readonly {
  path: string;
  frPath: string;
  title: string;
  updatedAt: string;
}[] = [
  {
    path: EN_ABOUT.path,
    frPath: EN_ABOUT.frPath,
    title: 'About SharpIt',
    updatedAt: EN_ABOUT.updatedAt,
  },
  ...Object.values(EN_PILLARS).map((p) => ({
    path: `/en/${p.slug}`,
    frPath: p.frPath,
    title: `${p.sport} coach`,
    updatedAt: p.updatedAt,
  })),
  {
    path: `/en/${EN_ROUNDUP.slug}`,
    frPath: EN_ROUNDUP.frPath,
    title: 'Best AI triathlon coach apps',
    updatedAt: EN_ROUNDUP.updatedAt,
  },
  ...Object.values(EN_COMPETITORS).map((c) => ({
    path: `/en/alternatives/${c.slug}`,
    frPath: c.frPath,
    title: `${c.name} alternative`,
    updatedAt: c.updatedAt,
  })),
];

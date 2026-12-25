import {
  LANDING_GATE_RULE_COUNT as RULES,
  LANDING_LINKS,
} from '@sharpit/app/lib/landing/landing-copy';
import type { CompetitorData } from '../seo-competitors';
import type { PillarData } from '../seo-pillars';
import type { RoundupData } from '../seo-roundups';

// English pages mirror French ones fact for fact; product actions use the app's English labels
// (« Catch up on my week », « Key session », « Lighten »). Prices stay in euros, as the store shows.
const DATE = '2026-12-25';
const PRICE = '€12.99 a month or €99.99 a year';
const WATCH =
  'No, you can enter your sessions by hand. With a watch, they arrive on their own: Apple Watch (through Apple Health), Garmin or Strava. For the morning proposal to read your night, connect Apple Health or Garmin.';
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
  updatedAt: '2026-12-24',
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
  'morning-training-decision': {
    slug: 'morning-training-decision',
    frPath: '/decision-du-matin',
    updatedAt: DATE,
    sport: 'Today’s session',
    navLabel: 'Do today’s session or ease it?',
    metaTitle: 'Do today’s session or ease it? The morning decision',
    metaDescription:
      'Short night, low HRV, heavy legs: how to decide each morning whether to do, ease or push the planned session, and how SharpIt proposes it.',
    h1: 'Do today’s session or ease it? One decision every morning',
    tagline: 'Your night, HRV and load, read against your own normal before you train.',
    directAnswer:
      'To decide in the morning, compare your night, HRV and resting heart rate with your own normal, then look at your recent load. Everything is in your normal: do the session. One signal is down: keep the intensity and do less work. You have not recovered, or your HRV has been low for several days: take the hard work out. SharpIt does this reading every morning on iPhone and iPad, without a subscription, and proposes to lighten, push or keep the session. Nothing changes without your consent.',
    calloutText: `Three reasons at most and a confidence level. To push a session, the proposal must also pass the plan’s ${RULES} fixed rules.`,
    blocks: [
      {
        title: 'What is read before deciding',
        body: 'Your physical state and the zones you have flagged, your fatigue, your form today, the outdoor conditions and your progression. Your morning measurements are compared with your last fourteen days, never with an average. When two readings disagree, the more careful one wins.',
      },
      {
        title: 'When the session gets lighter',
        body: 'One signal is down: a hard session keeps its intensity, with about 40 % less work. You have not recovered, or your HRV has been low for several days: the hard work comes out and the session is a quarter shorter.',
      },
      {
        title: 'When the session gets harder',
        body: 'Everything must be in your range, and your last hard session at least two days old. Tempo blocks then go into your easy outing, without making it longer. Without HRV from the past weeks, nothing is added.',
      },
      {
        title: 'When nothing moves',
        body: 'If the difference is too small to matter, SharpIt proposes nothing. A race is never changed. When data is missing, the verdict says it is uncertain. The decision comes from fixed rules: two identical mornings give the same one.',
      },
    ],
    rows: [
      {
        topic: 'One signal down',
        fixedPlan: 'The planned session stays the same',
        sharpit: 'Intensity kept, about 40 % less work',
      },
      {
        topic: 'HRV low for several days',
        fixedPlan: 'Yours to interpret',
        sharpit: 'Hard work out, session a quarter shorter',
      },
      {
        topic: 'Everything in your normal',
        fixedPlan: 'The planned session stays the same',
        sharpit: 'Session kept, or a few tempo blocks in an easy outing',
      },
      {
        topic: 'The reasons',
        fixedPlan: 'None: the plan does not read your night',
        sharpit: 'Three at most, with a confidence level',
      },
      {
        topic: 'Your final say',
        fixedPlan: 'You follow or improvise',
        sharpit: 'Lighten, push or keep the plan',
      },
    ],
    faq: [
      {
        question: 'My HRV is low this morning. Should I do my session?',
        answer:
          'One low value says little: SharpIt treats a gap under 5 % as noise. If it stays low for several days, or if your night and resting heart rate point the same way, swap the hard work for easy work. Pain or illness calls for medical advice: SharpIt is a training tool, not a medical device.',
      },
      {
        question: 'I slept badly. Should I skip the session?',
        answer:
          'Not necessarily. One short night is more a reason to do less than to cancel. An easy session can often stay; a hard one gets shorter or moves.',
      },
      {
        question: 'Is the morning proposal free?',
        answer: `Yes, it is computed from your data without a subscription. ${PRICE_ANSWER}`,
      },
      { question: 'Do I need a watch?', answer: WATCH },
      {
        question: 'What if I disagree?',
        answer:
          'Choose to keep the plan: nothing changes. Your answer is kept with the advice and what followed.',
      },
    ],
    related: [
      { label: 'Online triathlon coach', href: '/en/triathlon-coach' },
      { label: 'Online running coach', href: '/en/running-coach' },
      { label: 'AI triathlon coach apps compared', href: '/en/best-ai-triathlon-coach-apps' },
      { label: 'AI running coach apps compared', href: '/en/best-ai-running-coach-apps' },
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
        competitor: 'Premium at $19.95 a month or $134.99 a year (pricing page, 25 December 2026)',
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
        competitor: '€14.99 to €89 a month, €199 with a coach (pricing page, 25 December 2026)',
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
  // Same sources and reading date as the French entries in seo-competitors.ts.
  transition: {
    slug: 'transition',
    frPath: '/alternatives/transition',
    updatedAt: DATE,
    name: 'Transition',
    metaTitle: 'Transition alternative: an AI triathlon coach that shows its reasons',
    metaDescription:
      'Transition covers iOS, Android and the web. SharpIt, on iPhone and iPad, shows its reasons every morning and keeps a version without a subscription.',
    h1: 'Transition alternative: an AI triathlon coach that shows its reasons',
    tagline: 'Two AI coaches for triathletes, two ways to decide.',
    directAnswer: `Transition is an AI triathlon coach on iOS, Android and the web, from sprint to full distance, at $19 a month or $139 a year after a 30-day trial. It proposes an adjusted plan when you miss key sessions. SharpIt does the same on iPhone and iPad: three reasons at most every morning, a confidence level and ${RULES} published fixed rules. The logbook, the morning proposal and one week every 30 days need no subscription.`,
    honestCompetitorStrengths: [
      'An iOS, Android and web app, announced in 30 languages.',
      'An adjusted plan proposed after missed key sessions, accepted in one tap.',
      'Many connected devices: Garmin, Apple Watch, COROS, Suunto, Wahoo, Zwift, Oura and WHOOP.',
    ],
    sharpitSolution: `SharpIt publishes its ${RULES} rules and shows what weighed on the morning decision. Without a subscription you keep your data, the morning proposal and one week written by the coach every 30 days.`,
    comparisonRows: [
      {
        feature: 'Missed key session',
        sharpit: '« Catch up on my week », you approve each change (Pro)',
        competitor: 'Adjusted plan proposed, accepted in one tap',
        winner: 'draw',
      },
      {
        feature: 'Morning reading',
        sharpit: 'Night, HRV, resting heart rate and load, three reasons at most',
        competitor: 'HRV, resting heart rate and sleep',
        winner: 'draw',
      },
      {
        feature: 'Plan rules',
        sharpit: `${RULES} fixed rules, published one by one`,
        competitor: 'Not detailed on the pages we read',
        winner: 'draw',
      },
      {
        feature: 'Platforms',
        sharpit: 'iPhone and iPad, plus a web logbook',
        competitor: 'iOS, Android and web',
        winner: 'competitor',
      },
      {
        feature: 'Connected devices',
        sharpit: 'Garmin, Apple Health, Strava, Withings',
        competitor: 'Garmin, Apple Watch, COROS, Suunto, Wahoo, Zwift, Strava, Oura, WHOOP',
        winner: 'competitor',
      },
      {
        feature: 'Without a subscription',
        sharpit: 'Your data, the morning proposal and one week every 30 days',
        competitor: '30-day trial',
        winner: 'sharpit',
      },
      {
        feature: 'Price',
        sharpit: PRICE,
        competitor: '$19 a month or $139 a year in the US (Transition site, 25 December 2026)',
        winner: 'draw',
      },
    ],
    faq: [
      {
        question: 'Transition or SharpIt for a first triathlon?',
        answer:
          'Both prepare a sprint. Transition fits better on Android, or with COROS, Suunto or Wahoo. SharpIt fits better if you want to understand each change and start without a subscription on iPhone.',
      },
      { question: 'Do I need a watch with SharpIt?', answer: WATCH },
      {
        question: 'Who should choose Transition?',
        answer:
          'The triathlete on Android or the web, or whose watch is neither a Garmin nor an Apple Watch.',
      },
    ],
  },
  theron: {
    slug: 'theron',
    frPath: '/alternatives/theron',
    updatedAt: DATE,
    name: 'Theron',
    metaTitle: 'Theron alternative: a triathlon coach that asks for your consent',
    metaDescription:
      'Theron recalculates the plan by itself after a missed session. SharpIt proposes the change, with its reasons, and waits for your consent.',
    h1: 'Theron alternative: your plan is repaired, and you keep the final say',
    tagline: 'The same problem, a missed session. Two different answers.',
    directAnswer: `Theron is an adaptive triathlon coach that recalculates your schedule by itself when you miss a session and lowers the intensity when HRV or sleep is low. It costs $19.99 a month or $119.99 a year in the US, after a 30-day trial. SharpIt reads the same signals but proposes the change: three reasons at most, a confidence level, ${RULES} fixed rules, and nothing moves without your consent.`,
    honestCompetitorStrengths: [
      'A swim, bike, run and strength plan, from sprint to full distance, bricks included.',
      'Session export to Apple Watch, Garmin, COROS and Rouvy.',
      'An app in seven languages.',
    ],
    sharpitSolution:
      'SharpIt does not change your week for you. « Catch up on my week » (Pro) shows the new end of the week, and you accept or refuse each change. In the morning you can lighten, push or keep the session.',
    comparisonRows: [
      {
        feature: 'Missed session',
        sharpit: 'New end of week proposed, you approve (Pro)',
        competitor: 'Future schedule recalculated automatically',
        winner: 'draw',
      },
      {
        feature: 'HRV and sleep',
        sharpit: 'Proposal to lighten, push or keep',
        competitor: 'Intensity lowered when recovery is low',
        winner: 'draw',
      },
      {
        feature: 'Sending to the watch',
        sharpit: 'Garmin: runs, rides and swims (Pro)',
        competitor: 'Apple Watch, Garmin, COROS and Rouvy',
        winner: 'competitor',
      },
      {
        feature: 'Languages',
        sharpit: 'English and French',
        competitor: 'Seven languages',
        winner: 'competitor',
      },
      {
        feature: 'Without a subscription',
        sharpit: 'Your data, the morning proposal and one week every 30 days',
        competitor: '30-day trial',
        winner: 'sharpit',
      },
      {
        feature: 'Price',
        sharpit: PRICE,
        competitor:
          '$19.99 a month or $119.99 a year in the US; about €17.99 a month in the eurozone (Theron site, 25 December 2026)',
        winner: 'sharpit',
      },
    ],
    faq: [
      {
        question: 'Which one if I often miss sessions?',
        answer:
          'Theron if you want the plan to redo itself. SharpIt if you want to see the change and approve it.',
      },
      { question: 'Do I need a watch with SharpIt?', answer: WATCH },
      {
        question: 'Who should choose Theron?',
        answer:
          'The triathlete who trains with an Apple Watch or a COROS and wants sessions sent to it.',
      },
    ],
  },
  athletica: {
    slug: 'athletica',
    frPath: '/alternatives/athletica',
    updatedAt: DATE,
    name: 'Athletica',
    metaTitle: 'Athletica alternative: an AI coach that proposes, you approve',
    metaDescription:
      'Athletica covers triathlon, cycling, rowing and HYROX. SharpIt, on iPhone and iPad, ties the morning decision to a change you approve.',
    h1: 'Athletica alternative: from the explanation to a change you approve',
    tagline: 'Training science, explained and applied to today’s session.',
    directAnswer: `Athletica is a training platform built on sport science: triathlon, duathlon, running, cycling, rowing and HYROX, at $19.90 a month or $189 a year. Its workouts adjust to your performance and recovery, and its AI coach explains without modifying the plan. SharpIt, on iPhone and iPad, proposes every morning to keep, lighten or push the session, then applies the change if you accept it. ${RULES} fixed rules check the plan.`,
    honestCompetitorStrengths: [
      'A documented method, with plenty of content on physiology.',
      'Sports SharpIt does not plan: rowing, HYROX, cross-country skiing.',
      'Web, iOS and Android, with Garmin, Strava, COROS, Wahoo and Concept2.',
    ],
    sharpitSolution:
      'With SharpIt, the conversation can reach the plan: the coach (Pro) proposes a change, the guardrails check it and you accept it or not. In the morning, the proposal comes with its reasons.',
    comparisonRows: [
      {
        feature: 'Role of the AI coach',
        sharpit: 'Proposes plan changes that you approve (Pro)',
        competitor: 'Explains and suggests, without modifying the plan',
        winner: 'sharpit',
      },
      {
        feature: 'Session adjustment',
        sharpit: 'Morning proposal and « Catch up on my week » (Pro)',
        competitor: 'From your performance and recovery',
        winner: 'draw',
      },
      {
        feature: 'Sports',
        sharpit: 'Triathlon, running, cycling, swimming and strength',
        competitor: 'Triathlon, duathlon, running, cycling, rowing, HYROX, cross-country skiing',
        winner: 'competitor',
      },
      {
        feature: 'Platforms',
        sharpit: 'iPhone and iPad, plus a web logbook',
        competitor: 'Web, iOS and Android',
        winner: 'competitor',
      },
      {
        feature: 'Price',
        sharpit: PRICE,
        competitor:
          '$19.90 a month, $99 for six months or $189 a year (pricing page, 25 December 2026)',
        winner: 'draw',
      },
    ],
    faq: [
      {
        question: 'Does Athletica’s AI coach change the plan?',
        answer:
          'No, its site says so: the coach does not automatically modify your training. Workouts adjust through another system. In SharpIt, the coach can propose a change, and you approve it.',
      },
      { question: 'Do I need a watch with SharpIt?', answer: WATCH },
      {
        question: 'Who should choose Athletica?',
        answer: 'The athlete who enjoys physiology, or who prepares rowing or HYROX.',
      },
    ],
  },
  mottiv: {
    slug: 'mottiv',
    frPath: '/alternatives/mottiv',
    updatedAt: DATE,
    name: 'MOTTIV',
    metaTitle: 'MOTTIV alternative: a triathlon plan that reads your night',
    metaDescription:
      'MOTTIV offers a plan written by coaches, free for one race. SharpIt reads your night and load every morning and proposes to adjust the session.',
    h1: 'MOTTIV alternative: a plan that reads your night before your session',
    tagline: 'A plan written by coaches on one side, a decision every morning on the other.',
    directAnswer: `MOTTIV offers triathlon and running plans written by human coaches, with a free version for one race at a time. Premium, at $19.99 a month or $179.99 a year, adds unlimited races and device connections. SharpIt starts from your measurements: it reads your night and load every morning, proposes to adjust the session and repairs the week when a session is missed. ${RULES} fixed rules check every session.`,
    honestCompetitorStrengths: [
      'A free personalised plan for one race at a time.',
      'Guided strength and mobility workouts, and nutrition suggestions.',
      'Plans written by coaches for running, triathlon, duathlon and swimrun.',
    ],
    sharpitSolution:
      'SharpIt connects your sources even without a subscription, and uses them every morning: keep, lighten or push the session. With Pro, the full plan is built towards your race and repaired when you miss a session.',
    comparisonRows: [
      {
        feature: 'Free plan',
        sharpit: 'One week written by the coach every 30 days',
        competitor: 'A full plan for one race at a time',
        winner: 'competitor',
      },
      {
        feature: 'Devices without a subscription',
        sharpit: 'Garmin, Apple Health, Strava, Withings',
        competitor: 'No, connections need Premium',
        winner: 'sharpit',
      },
      {
        feature: 'Reading of sleep and HRV',
        sharpit: 'Yes, every morning',
        competitor: 'Not mentioned on the pages we read',
        winner: 'sharpit',
      },
      {
        feature: 'Who writes the plan',
        sharpit: 'A rule engine and an AI coach',
        competitor: 'Human coaches',
        winner: 'draw',
      },
      {
        feature: 'Platforms',
        sharpit: 'iPhone and iPad, plus a web logbook',
        competitor: 'iOS and Android',
        winner: 'competitor',
      },
      {
        feature: 'Price',
        sharpit: PRICE,
        competitor:
          'Free, or Premium at $19.99 a month or $179.99 a year (pricing page, 25 December 2026)',
        winner: 'draw',
      },
    ],
    faq: [
      {
        question: 'Is MOTTIV really free?',
        answer: 'Yes, for one race at a time. Device connections and unlimited races need Premium.',
      },
      {
        question: 'Does SharpIt have a free plan?',
        answer:
          'One week written by the coach every 30 days, on top of your data and the morning proposal. The full plan is in Pro, at €12.99 a month.',
      },
      {
        question: 'Who should choose MOTTIV?',
        answer:
          'The beginner who wants a full plan without paying and does not need to connect a watch.',
      },
    ],
  },
};

export const EN_ROUNDUP: EnPage<RoundupData> = {
  slug: 'best-ai-triathlon-coach-apps',
  frPath: '/comparatifs/meilleures-applications-coach-triathlon-ia',
  updatedAt: DATE,
  metaTitle: 'The 9 best AI triathlon coach apps in 2026',
  metaDescription:
    'Compared by the SharpIt team, criteria published: TriDot, Transition, Theron, Humango, Athletica, MOTTIV, Garmin. Prices read on 25 December 2026.',
  h1: 'The 9 best AI triathlon coach apps in 2026',
  tagline:
    'Written by the SharpIt team. We rank ourselves first: here are our criteria, judge for yourself.',
  directAnswer: `In 2026, nine apps prepare a triathlon with a plan that adjusts or with a coach: SharpIt, TriDot, Transition, Theron, Humango, Athletica, Garmin Triathlon Coach, MOTTIV and TrainingPeaks. SharpIt (that is us, iPhone and iPad, English and French) reads your night every morning, repairs the week when a session is missed and checks every session against ${RULES} fixed rules; Pro costs €12.99 a month. TriDot suits race predictions. Transition and Humango also run on Android. Theron recalculates the plan by itself. Garmin Triathlon Coach comes with a compatible watch, and MOTTIV has a free plan.`,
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
      pricing: '€14.99 to €89 a month, €199 with a coach',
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
      name: 'Transition',
      bestFor: 'Triathletes on Android or the web, or with COROS, Suunto or Wahoo',
      pricing: '$19 a month or $139 a year, 30-day trial',
      strengths: [
        'iOS, Android and web, announced in 30 languages.',
        'After missed key sessions, an adjusted plan is proposed and accepted in one tap.',
        'Reads HRV, resting heart rate and sleep.',
      ],
      weaknesses: ['Subscription after the 30-day trial.'],
      verdict: 'The widest in platforms among the AI coaches built for triathlon.',
    },
    {
      rank: 4,
      name: 'Theron',
      bestFor: 'Triathletes who want a plan recalculated with nothing to approve',
      pricing: '$19.99 a month or $119.99 a year, 30-day trial',
      strengths: [
        'The schedule recalculates by itself after a missed session.',
        'Intensity drops when HRV or sleep is low.',
        'Exports to Apple Watch, Garmin, COROS and Rouvy.',
      ],
      weaknesses: [
        'Subscription after the 30-day trial.',
        'The plan changes without asking for your consent.',
      ],
      verdict: 'The closest to SharpIt, for those who prefer automatic to approved.',
    },
    {
      rank: 5,
      name: 'Humango',
      bestFor: 'Triathletes on Android, or with Polar or Suunto',
      pricing: '$16.99 a month for one sport, $28.99 for triathlon',
      strengths: [
        'Plans from sprint to full distance.',
        'The plan adapts after a missed session, travel or fatigue.',
        'Garmin, Apple Health, Strava, Wahoo, Polar and Suunto connected.',
        'A mode for human coaches who follow several athletes.',
      ],
      weaknesses: ['Triathlon needs the more expensive plan.'],
      verdict: 'A flexible choice when your schedule keeps changing.',
    },
    {
      rank: 6,
      name: 'Athletica',
      bestFor: 'Athletes who enjoy physiology',
      pricing: '$19.90 a month, $99 for six months or $189 a year, two-week trial',
      strengths: [
        'Plans of 8 to 24 weeks, from sprint to full distance.',
        'Workouts adjusted to your performance and recovery.',
        'Also covers rowing, HYROX and duathlon.',
      ],
      weaknesses: ['The AI coach explains but does not modify the plan.'],
      verdict: 'To understand your training as much as follow it.',
    },
    {
      rank: 7,
      name: 'Garmin Triathlon Coach',
      bestFor: 'Owners of a compatible Garmin watch, from sprint to half',
      pricing: 'Included with a compatible Garmin watch',
      strengths: [
        'Sprint, olympic and half plans, adjusted to your race and measurements.',
        'The plan adjusts when you miss a session.',
        'Bike-to-run bricks about every other week.',
      ],
      weaknesses: [
        'Only for compatible Garmin watches.',
        'Garmin does not list the full distance among its plans.',
      ],
      verdict: 'Enough for a first sprint or half with a recent Garmin.',
    },
    {
      rank: 8,
      name: 'MOTTIV',
      bestFor: 'Beginners who want a full plan without paying',
      pricing: 'Free for one race at a time, Premium at $19.99 a month or $179.99 a year',
      strengths: [
        'Plans written by human coaches.',
        'A free version with a personalised plan.',
        'Strength, mobility and nutrition included.',
      ],
      weaknesses: [
        'Device connections need Premium.',
        'No reading of HRV or sleep mentioned on the pages we read.',
      ],
      verdict: 'The best free start, without an AI coach.',
    },
    {
      rank: 9,
      name: 'TrainingPeaks',
      bestFor: 'Triathletes followed by a human coach',
      pricing:
        'Free basic account, Premium at $19.95 a month or $134.99 a year, plans sold separately',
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
        'SharpIt Pro (« Catch up on my week », with your consent), Transition, Theron, Humango and Garmin Triathlon Coach all say their plan adjusts after a missed session. Theron and Garmin do it by themselves; SharpIt and Transition propose the change. On TrainingPeaks, your coach or you move the session.',
    },
    {
      question: 'Is there a free AI triathlon coach?',
      answer:
        'MOTTIV has a free plan for one race at a time, written by coaches, and Garmin Triathlon Coach comes with a compatible Garmin watch. In SharpIt, the logbook, measurements and the morning proposal are free, with one coach-written week every 30 days; the full plan and the coach are in Pro, at €12.99 a month.',
    },
    {
      question: 'Can an app prepare an Ironman?',
      answer:
        'SharpIt, TriDot, Transition, Theron, Humango, Athletica and MOTTIV all offer plans up to the full distance. Garmin Triathlon Coach lists sprint, olympic and half.',
    },
  ],
};

export const EN_RUNNING_ROUNDUP: EnPage<RoundupData> = {
  slug: 'best-ai-running-coach-apps',
  frPath: '/comparatifs/meilleures-applications-plan-entrainement-running',
  updatedAt: DATE,
  metaTitle: 'The 6 best AI running coach apps in 2026',
  metaDescription:
    'Compared by the SharpIt team, criteria published: Runna, RunMotion Coach, AI Endurance, Garmin Run Coach, Nike Run Club. Prices read on 25 December 2026.',
  h1: 'The 6 best AI running coach apps in 2026',
  tagline:
    'Written by the SharpIt team. We rank ourselves first: here are our criteria, judge for yourself.',
  directAnswer: `In 2026, the right running app depends on what goes wrong in your week. If sessions get missed and nights are short, SharpIt (that is us, iPhone and iPad) proposes a change every morning for free, and repairs the week with Pro at €12.99 a month. Runna has plans from elite coaches for 5K to ultra. RunMotion Coach has a free plan for your goal and covers trail. AI Endurance forecasts your race and reads HRV. Garmin Run Coach comes with a compatible watch, and Nike Run Club is free with audio-guided runs.`,
  selectionCriteria: [
    'Does the plan repair itself after a missed session, and does it ask for your consent?',
    'Reading of morning recovery (sleep, heart rate, HRV).',
    'Distances covered, from 5K to marathon and beyond.',
    'Connected watches and sources (Garmin, Apple Watch, Strava).',
    'What stays free, and price clarity.',
  ],
  apps: [
    {
      rank: 1,
      name: 'SharpIt',
      bestFor: 'Runners preparing a race with a busy week, with or without triathlon',
      pricing: `Free (data and one week every 30 days) · Pro ${PRICE}, no commitment`,
      strengths: [
        'A plan that repairs itself when a session is missed; nothing changes without your consent (Pro).',
        'One decision every morning, three reasons at most and a confidence level.',
        `${RULES} rules checked before every session.`,
        'Running, cycling, swimming and strength in one plan.',
      ],
      weaknesses: [
        'iPhone and iPad only, no Android app.',
        'No audio guidance.',
        'Garmin: data arrives from the day you connect, without history.',
        'A young app with a small community.',
      ],
      verdict: 'For the runner whose week often goes off track.',
    },
    {
      rank: 2,
      name: 'Runna',
      bestFor: 'Runners who want plans from elite coaches, from 5K to ultra',
      pricing: '$19.99 a month or $119.99 a year, 7-day trial',
      strengths: [
        'Plans built by elite coaches, adapted to your performance.',
        'Syncs with Apple Watch, Garmin, COROS, Fitbit, Suunto and Strava.',
        'Strength routines and human support included.',
      ],
      weaknesses: ['Running first: no combined swim, bike and run plan on the pages we read.'],
      verdict: 'A complete choice if running is your only sport.',
    },
    {
      rank: 3,
      name: 'RunMotion Coach',
      bestFor: 'Road and trail runners who want to start free',
      pricing: 'Free plan, Premium at $19.99 a month or $119.99 a year, 7-day trial',
      strengths: [
        'A free personalised plan for road, trail or wellness.',
        'From 5K to ultra trail, with hills and marathon pace.',
        'Sends workouts to Apple Watch, Garmin, COROS, Suunto and Polar (Premium).',
      ],
      weaknesses: ['The plan that adjusts to your fitness is part of Premium.'],
      verdict: 'A good start for trail runners.',
    },
    {
      rank: 4,
      name: 'AI Endurance',
      bestFor: 'Data-minded runners who also cycle or race triathlon',
      pricing: '€18 a month or €180 a year, 14-day trial',
      strengths: [
        'A race forecast from a model trained on your own workouts.',
        'Reads overnight HRV and resting heart rate, and proposes an easier workout.',
        'Web, iOS and Android, with many connected watches.',
      ],
      weaknesses: ['Subscription after the 14-day trial.'],
      verdict: 'The most detailed for athletes who like models and forecasts.',
    },
    {
      rank: 5,
      name: 'Garmin Run Coach',
      bestFor: 'Owners of a compatible Garmin watch',
      pricing: 'Included with a compatible Garmin watch',
      strengths: [
        'Workouts that adapt to your performance and recovery.',
        'Nothing else to install or pay.',
      ],
      weaknesses: ['Only for compatible Garmin watches.'],
      verdict: 'Enough for many runners who already own the watch.',
    },
    {
      rank: 6,
      name: 'Nike Run Club',
      bestFor: 'Running for pleasure, guided by voice',
      pricing: 'Free',
      strengths: [
        'Audio-guided runs by coaches and athletes.',
        'Ready-made plans, up to the marathon.',
      ],
      weaknesses: ['No reading of recovery mentioned on its App Store page.'],
      verdict: 'The friendliest way to start running.',
    },
  ],
  faq: [
    {
      question: 'Which running app adjusts the plan when I miss a workout?',
      answer:
        'SharpIt Pro proposes a new end of week with « Catch up on my week » and waits for your consent. Runna proposes to realign the plan after more than three missed workouts. RunMotion Coach reorganises the plan when you edit your week, in Premium. In AI Endurance, you ask the coach to move or skip a workout and confirm the change.',
    },
    {
      question: 'Is there a free AI running coach?',
      answer:
        'RunMotion Coach has a free plan for your goal, and Nike Run Club is free with ready-made plans. SharpIt keeps the logbook, the morning proposal and one coach-written week every 30 days free; the full plan and the coach are in Pro.',
    },
    {
      question: 'Can an app replace a human running coach?',
      answer:
        'For many amateurs, an app that adjusts the plan is enough. A human coach remains useful for an elite goal or after an injury.',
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
    title: p.navLabel ?? `${p.sport} coach`,
    updatedAt: p.updatedAt,
  })),
  {
    path: `/en/${EN_ROUNDUP.slug}`,
    frPath: EN_ROUNDUP.frPath,
    title: 'Best AI triathlon coach apps',
    updatedAt: EN_ROUNDUP.updatedAt,
  },
  {
    path: `/en/${EN_RUNNING_ROUNDUP.slug}`,
    frPath: EN_RUNNING_ROUNDUP.frPath,
    title: 'Best AI running coach apps',
    updatedAt: EN_RUNNING_ROUNDUP.updatedAt,
  },
  ...Object.values(EN_COMPETITORS).map((c) => ({
    path: `/en/alternatives/${c.slug}`,
    frPath: c.frPath,
    title: `${c.name} alternative`,
    updatedAt: c.updatedAt,
  })),
];

# ADR-262: A body composition is read on one scale

- **Status:** Accepted
- **Date:** 2027-01-01

## Context

The athlete's page of the weight now draws the fat through time. Their scale changed on 2026-07-02 (Renpho, then Withings): body fat went from 14.5 % to about 9 %, the visceral index from 6 to 1.2, in a day. The body had not changed, the instrument had. The visceral index was also held to Tanita's range (healthy up to 12) whatever the brand, while [Withings](https://support.withings.com/hc/articles/11072390984081) ends its own at 5.

A check of what the pages say against the literature also found one sentence going too far: a weight that moves over two weighings was explained by « water or appetite », which two readings cannot tell apart.

## Decision

1. **Every composition metric but the weight keeps only the weighings of the scale that gave the latest one** (`onLatestScale`), in the series, the overview's comparison and the health markers. Scales agree on weight; the older readings stay stored.
2. **The visceral index is held to its brand's range**: Withings up to 5, the others up to Tanita's 12.
3. **The sentence on a fast weight** says that two weighings do not make a trend and that water counts, without naming a cause.

## Consequences

- After a change of scale, the fat starts again from the first weighing on the new one.
- Consumer scales misread the fat mass by 2 to 4 kg against DXA ([JMIR 2021](https://pmc.ncbi.nlm.nih.gov/articles/PMC8122302/)); the app says so beside the curve.
- A Renpho index is still held to Tanita's range: no range of its own was found.

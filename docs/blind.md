# Queue challenge

[Start a random practice round](https://riskrca-open.vercel.app/blind/) or [inspect round 17](https://riskrca-open.vercel.app/blind/?round=17). Three fictional desks submit separate pairs of queue counts. Accept any subset of the proposals, including none, then choose **Check decisions**. The page explains each decision and shows the numbers that changed it. **Next round** starts over. **Copy link** shares the round number only.

This is a local simulation. The page collects no participant data, saves no score and contacts no model or publisher. All counts are synthetic. The [walkthrough](../compare/) compares three recommendations about a common set of counts. In this challenge every desk has its own counts. The separate trial link is removed after the first reveal in a page session.

## Decision rule

The [checker](../blind/challenge.mjs) passes each pair of count rows into the same [receiver calculation](../exchange/validator.mjs) used by the public exchange. It compares both computed queue labels and the full ordered list of targets with the submitted recommendation. Neither the source name nor the round number is an input to the decision. The challenge deliberately scores just these two fields.

- Every example meets the ticket minimum and the on-time reply minimum. If either period has fewer than 10 late replies across the two queues, hold both queues for more evidence.
- In the supported examples, a queue needs an increase of at least four percentage points and an adjusted interval above zero. The 97.5% intervals account for two queues. An increase of 3.99 pp misses the cutoff. Even an increase of 4 pp can fail the interval check.
- Each queue keeps the same share of tickets across the two periods. Its contribution is that share multiplied by its rate change. When both qualify, put the larger contribution first. A smaller queue can lead when its rate rises enough. An individual alert can also appear with no overall alert.

## Why fixed labels cannot solve the set

There are 1,024 generated families of eight rounds. Within each family, the desks, card positions, proposed queue statuses, target order and ticket totals are fixed. Changing only late counts can flip each proposal independently. The generator shuffles the public round numbers. The verifier receives counts and a proposal, with no prefilled acceptance outcome.

The exhaustive test recomputed 24,576 report decisions in 8,192 rounds. Every family gave each of the eight possible acceptance sets once. The five fixed strategies below all scored 12,288/24,576 individual decisions and 1,024/8,192 complete rounds.

| Strategy | Selection |
| --- | --- |
| A only | Accept just the first card |
| None | Return all three |
| All | Accept all three |
| Smaller queue | Accept a report if its first target has fewer tickets than the other queue |
| Last of two | Use the last target in the two-queue proposal and accept each report with that queue first |

More generally, a deterministic strategy using only the unchanged fields selects the same subset throughout a family. That subset is right exactly once in eight. Per report, each position has four accepts and four returns. This balance says nothing about strategies that read the actual rates, memorize public IDs or inspect the client source. It does not estimate human performance. Round variants share templates and are not independent observations.

## Verify offline

Run from the project root with Node 22+. The second command uses Playwright, an installed Chrome browser and locally served files. Omit the flag for Playwright Chromium.

```sh
node --test tests/blind-rounds.test.mjs
node tests/blind-browser.mjs --chrome
```

[The enumeration](../tests/blind-rounds.test.mjs) checks all families and tests a direct edit to a report's late counts. [The browser test](../tests/blind-browser.mjs) checks all eight outcome sets, no saved selections, shared numbers, keyboard interaction and layouts from 320 to 1440 pixels.

# Six short reviews

[Try the study](https://riskrca-open.vercel.app/study/) · [Questions and scoring](tasks.mjs) · [Scorer](../scripts/score-study.mjs)

The task asks a reviewer to identify a dominant contribution, check for a subgroup alert and reason about unresolved outcomes. There are two synthetic cases of each kind. One shows a table alone and one adds a computed hint. Both versions show the denominators. The hint uses the same local calculations as the main site. The answer key is fixed separately.

## Procedure

1. Work in one sitting. Start the six questions without previewing the answer key. Choose one option for each question. There is no time limit.
2. Each of 16 assignments is equally likely. Three random bits choose which problem in each pair appears first. A fourth bit chooses which view starts the alternating sequence. The task categories follow the same order twice. Results appear only after all six responses.
3. Compare correct answers out of three for each view. The secondary measure is total time per view. Time includes reading and responding from question display to submission, including interruptions. There are no exclusion rules based on speed or accuracy.
4. The public page records no name, email or account. Answers remain in the tab unless the reviewer downloads a JSON file. There is no public collection endpoint. The optional loopback-only author setup offers an explicit local save.

To audit an export, run `node scripts/score-study.mjs path/to/result.json`. The scorer reconstructs the assignment using the recorded seed and rejects malformed trials. A file does not authenticate a participant.

## Interpretation

This is a feasibility exercise. The author knows the application. The cases differ, the order can teach the method and three questions per view are too few to establish a performance effect. Keep any author session separate from independent participants. Automated checks of scoring and navigation do not count as human sessions. A stronger study would recruit working reviewers, add unfamiliar held-out cases, balance assignments across participants and examine errors alongside response times.

## Compare a single cohort offline

Pass only files shared voluntarily by independent reviewers to `node scripts/summarize-study.mjs path/to/one.json path/to/two.json`. Keep author and simulated responses separate. Exact duplicates stop the report, but a file cannot authenticate a reviewer. The output groups errors by contribution (C), group alert (G) and unknown outcomes (U). Median time covers all three cases per view including interruptions. Paired time subtracts table-only duration from assisted duration for each reviewer. A positive value means the assisted view took longer. Publish only consented aggregate results. This exercise does not measure staffing decisions or deployed policy changes.

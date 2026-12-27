# Queue review study

[Volunteer exercise](https://riskrca-open.vercel.app/trial/) · [Source and manual key](design.mjs)

Recruit independently of project development. A volunteer reviews ten synthetic reports working alone, without seeing the demo or answers. Every report shows the label comparison. One per pair adds the two rate changes computed from the underlying tickets. This is a test of the incremental value of displaying deltas. It cannot establish savings from an agent, remote verification or a rollout. The full product also tests sampling uncertainty. The exercise isolates the four-point threshold using exact displayed rates with large equal denominators.

Each condition contains two valid reports, one internally consistent error, one field conflict and one missing record. Five independent within-pair swaps, two starting conditions and five category rotations give 320 equally likely assignments. Conditions alternate, and there is no feedback until all reports are complete. Different participants may receive the same assignment. Readers see the aid so the intervention is not blinded. Learning and order effects remain possible.

Primary measures are wrong reports accepted out of two per condition and valid reports returned out of two. Report missed coherent errors, valid holds, missed holds, total correct and paired elapsed time including interruptions. Keep all complete consenting independent results, separate author or automated tests, record incomplete participation separately if known. Do not infer general impact from a small convenience sample.

Use `node scripts/score-routing.mjs path/to/files/*.json` at the repository root. The script reconstructs assignments and fails on invalid or duplicate responses. Records cannot establish identity or prove human authorship. Never commit participant files. Publish only consented aggregate results, and suppress small subgroup breakdowns.

For an aggregate Markdown table run `node scripts/routing-report.mjs path/to/files/*.json` on the same consenting records. It omits paths, individual data, roles and session IDs. The coherent-error denominator is one report per person in each condition. Validate consent and eligibility outside the program before interpreting or sharing results.

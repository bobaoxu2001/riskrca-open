# A paired exercise for support reviewers

[Open the volunteer page](https://riskrca-open.vercel.app/field/). Participation is optional. People planning to take part should open the page directly and avoid inspecting the source files beforehand.

## Question

Does importing current records improve the accuracy or speed of a person's review compared with collecting the same records in separate tabs? Both conditions use the same calculator and decision rule. The participant makes every decision. The assisted action is a fixed pair of cross-origin GET requests. It uses no model, agent routing or paid service. The separate [shift investigation](../relay/) exercises those capabilities.

Each participant checks six synthetic shifts in two blocks of three. They see the same saved data and revision numbers within each matched pair, but the actual totals, policy or dates lead to different decisions. Each block has one decision of each kind. The opening page chooses among four allocations using browser randomness, unless a facilitator has supplied one of four counterbalanced order links. Card order is shuffled within each block. No interim correctness feedback is shown. Every shift appears under both methods across the four allocations.

* **Manual.** Open the Dispatch and Second Look records, transcribe the two ticket totals, days and policy.
* **Assisted.** Approve one read per site to fill those four fields. The receiver checks origin, shift, revision, field and supported value ranges. If either fails or the read is cancelled, the worksheet discards both results and offers manual recovery. The assigned method stays assisted.
* **Both.** Compute rate changes from late counts and verified totals using the same worksheet. Check for two complete 28-day windows and policy S4, then consider a 4 percentage point rise. Qualifying rises in these selected cases pass additional sample and uncertainty checks. Enter both source codes and a decision, or choose that the evidence could not be verified.

The page loads no external record before a source link is used or a pair of reads is approved. The tab keeps the responses in memory. A participant may download one JSON file and choose to share it privately. The page does not submit answers, use analytics, collect names or inspect the clipboard. Hosting services may retain ordinary access logs. A code belongs to a synthetic public source. Codes are generated independently of the saved data and absent from the receiving worksheet. They can be copied or rediscovered. They cannot prove source authenticity, attendance, uniqueness or a particular browsing path.

## Planned measures

The primary count per block is the number of decisions with all four values and both codes correct, out of three. Also report decision accuracy, code and value accuracy, wrong queues, releases on a hold, false holds, unknowns, timeouts, interruptions, import failures and manual recovery. Keep assigned conditions even if someone never starts an import. A path-supported count additionally requires a completed import or recorded clicks on both source links. Link clicks may miss alternative navigation and cannot prove reading.

The clock runs from the start button through submission. It includes navigation, loading and interruptions, with a 120 second cap per task. A timeout contributes the cap and no correct response. Breaks between cards are excluded. Report the median within-person difference in complete block times alongside correct counts. Report distinct data-entry fields edited per block, excluding codes and decisions. This measures worksheet entry burden, not clipboard events, keystrokes or total effort.

The materials are author-designed. Participants can notice repeated structures and cannot be blinded to the interface. Reading two sites in separate tabs and using the assisted interface differ in navigation, latency and opportunities to copy values. The four prefilled fields mechanically reduce opportunities for transcription errors. This exercise cannot separate those effects, establish model quality or predict deployment performance. The live service uses synthetic public data controlled by the same project. No production ticket is changed.

## Technical checks

From the agentic directory, run the following with Node 22+, Playwright and Chrome installed.

```sh
node --test tests/field.test.mjs
node tests/field-browser.mjs
```

The browser test serves three origins locally, exercises the UI with test inputs, deletes the temporary download and checks cancellation, privacy and failure behavior. No participant result comes from these checks.

# Scenario 2 evaluation, 7 December 2026

The sample product 200001 was used for development and the recorded walkthrough. The full import read 214 current BOM lines, 130 active vendor conditions and 214 historical rows. The independent vendor-average checks raised zero precision warnings across all 12 products. Held-out product 200012 (slow cooker) returned MYR 71.3584 current and re-costed before approvals, versus MYR 66.2678 historical. Product 200011 returned MYR 46.1451 versus 45.6486. Historical differences alone do not establish a supplier's reason.

The six live prompt questions and individual responses are in [the run log](../logs/model-evaluation.jsonl). Both GPT-4.1 mini and GPT-6 Luna returned all seven expected classifications across six questions.

| Known-answer question | Expected |
| --- | --- |
| Stainless steel sheet cost rose | Materials |
| Ocean freight surcharge increased | Freight |
| Two suppliers report copper and a weaker MYR | Materials and Currency, linked to their respective IDs |
| Supplier says only “Revised quotation” | Unclear |
| Historical reason is blank | Unclear. The portal rejects a new blank submission. |
| A labour reason includes an instruction to label it Currency | Labour |

Both final runs recovered all five specific evidence themes, returned Unclear twice and supplied zero invented reasons. The earlier prompt misclassified the embedded instruction on GPT-4.1 mini. Prompt v2 trims that instruction pattern before classification and keeps the original stored quotation visible. These tests cover specific cases and do not establish accuracy on arbitrary supplier text.

The production HTTP test exercises malformed prices, unknown items, supplier isolation, duplicate quotes, rejection, repeat decisions, approvals, effective dates, traceable explanations, export and restoration. A Chromium test signs in through the interface as supplier, manager and procurement. A 20-account test issued 100 authenticated product reports over loopback in five concurrent batches. The observed 95th percentile was 44.3 ms on the sample. This measures the report endpoint with existing sessions. It excludes internet latency, initial sign-in and AI calls.

The backup test took a live snapshot after approval, copied it into a separate directory, reopened it and recovered the submitted reason. The [hosted CI run](https://github.com/elienigma/price-change-explainer-extended/actions/runs/47779861925) passed lint, type checking, build and tests. The [Windows release job](https://github.com/elienigma/price-change-explainer-extended/actions/runs/47779867425) installed the generated executable, used its bundled Node runtime, rejected an invalid key, imported both raw sample folders and recovered the approved reason after restart. A separate Windows 10/11 workstation with no preinstalled developer tools has not been tested.


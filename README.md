# Randicor Supplier Portal

Suppliers submit prices and reasons. An item manager reviews each quote. Procurement can see how an approval changes a finished product’s cost in MYR and trace each explanation to its supplier.

## Which scenario fits you?

Choose this portal when suppliers and item managers can adopt a shared approval process. For a team that still collects Excel price lists, use the [Scenario 1 desktop explainer](https://github.com/elienigma/price-change-explainer).

## Try the portal

Download and open the [Windows installer](https://github.com/elienigma/price-change-explainer-extended/releases/latest/download/RandicorSupplierPortalSetup.exe), then open **Randicor Supplier Portal** from Start. First run asks for a provider key, model, data source and the first administrator. Choose **Use sample data** for the fictional 1.8 L rice cooker (200001). Local Windows users can browse to the SAP export and company folders instead.

1. Test the key, create your administrator and sign in. Create a supplier account linked to MAJU TRADING, an item manager and a procurement account. Choose individual passwords of at least 12 characters.
2. As the supplier, submit a new price for an assigned component with an effective date and a reason. The manager reviews any variance warning and approves or rejects with a comment.
3. As procurement, select the rice cooker and a date on or after the approval’s effective date. Ask which component changed and why. The table compares last year, current SAP and the approved scenario. The manager can download the approved CSV for manual entry into SAP.

[Watch the recorded browser journey](docs/demo.webm)

![Supplier, manager and procurement walkthrough](docs/walkthrough.gif)

For a production build with Docker, set a random setup token and run the following from this directory. Open http://localhost:43820 and use that token during setup.

~~~powershell
$env:SETUP_TOKEN = [guid]::NewGuid().ToString()
$env:SETUP_TOKEN
docker compose up --build
~~~

The [developer guide](DEVELOPING.md), [architecture](ARCHITECTURE.md), [operator runbook](docs/runbook.md) and [evaluation](submission/evaluation.md) describe the source and checks.

## Time saved per question

One fictional 15-component product, one changed supplier quote, one approval. The manual numbers are planning estimates. The automated browser run measured 0.53 seconds for supplier entry, 1.00 second for manager review and 1.02 seconds for procurement. Human reading and judgment take longer. The operating estimate below adds explicit allowances for them.

| Step | Manual estimate, min | Portal estimate, min |
| --- | ---: | ---: |
| Supplier prepares and sends a quote | 4 | 1.01 |
| Manager verifies and approves one submission | 5 | 2.02 |
| Procurement locates the BOM, recalculates and checks the reason | 12 | 1.52 |
| Total | 21 | 4.55 |

Estimated saving is 16.45 minutes (78%). Review time rises with the number of submissions. Manual SAP entry remains a separate activity.

## Limits and rollout

The portal holds export-date FX and BOM quantities fixed when comparing approved quotes. A reason is a supplier statement. Ask for evidence when a reason is vague or an increase is flagged. A missing historical component or a cost outside export precision needs review. The AI assigns themes and the application displays the submitted words alongside them.

Start with two suppliers and one item manager for a two-week pilot. Allow roughly two staff-days for training and account setup, and one procurement day to reconcile a week of approved exports against SAP. Give suppliers who still email quotes a named onboarding contact. Assign a second reviewer for unusually large changes and an SAP operator to sign off each imported batch. Prioritize an import receipt and reconciliation dashboard after the pilot because a downloaded approval can still be entered twice in SAP.



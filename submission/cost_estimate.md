# AI cost estimate

On 7 December 2026 the evaluator sent six questions to each model. The JSONL log records input, output, token counts and elapsed time per question. The estimates use the model pages' published USD rates per million uncached input and output tokens, checked on the run date.

| Model | Input / output rate | Tokens in / out over six calls | Six calls | Average per question | 220 questions/month |
| --- | --- | --- | ---: | ---: | ---: |
| GPT-4.1 mini | $0.40 / $1.60 | 471 / 38 | $0.0002492 | $0.00004153 | $0.00914 |
| GPT-6 Luna | $0.10 / $0.50 | 465 / 74 | $0.0000835 | $0.00001392 | $0.00306 |

Monthly volume assumes ten short procurement questions on each of 22 working days. Cost equals (input tokens × input rate + output tokens × output rate) / 1,000,000. Larger BOM evidence sets, setup checks and retries add to these figures. Fallback summaries make no additional paid call. These are token-based estimates, not a provider invoice.

[GPT-4.1 mini pricing](https://developers.openai.com/api/docs/models/gpt-4.1-mini) · [GPT-6 Luna pricing](https://developers.openai.com/api/docs/models/gpt-6-luna) · [Measured run log](../logs/model-evaluation.jsonl)


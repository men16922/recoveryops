// Deliberately separate from the app. No web endpoint, user arguments or order input.
import { readFile, writeFile } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
const policyURL = new URL('../lib/merchant-policy.json', import.meta.url)
const reportURL = new URL('../lib/policy-evaluation.json', import.meta.url)
const modelId = 'amazon.nova-micro-v1:0'
const region = 'us-east-1'
const source = readFileSync(policyURL, 'utf8')
const policy = JSON.parse(source)
const policyHash = createHash('sha256').update(source).digest('hex')
const reviewedHash = 'ca88aae137cc0f053ac0ae432d66b9ad4c5a456a07ff106536e96dd910a0f401'
const instruction = [
  'Extract return rules for a wrong size sent by the store, never for buyer regret or gifts. Use the supplied public policy only.',
  'Return ONLY one JSON object with exactly the following keys. Use an integer for the two time periods, a boolean for each yes/no rule, and one uppercase clause ID per evidence field. If unknown, write null.',
  'contactDays: days after delivery to report a wrong size, contactSource: clause ID.',
  'prepaidLabel: seller pays for the label, labelSource: clause ID.',
  'refundStandardShipping: original standard shipping is refunded, shippingSource: clause ID.',
  'issueBusinessDays: business days after accepting the return to issue the refund, issueSource: clause ID.',
  'replacementNeedsStock: replacement depends on availability, stockSource: clause ID.',
  'Public policy follows.',
  source,
].join('\n')
export function validate(report) {
  assert.equal(policyHash, reviewedHash, 'The reviewed version of this policy is required.')
  assert.equal(report.modelId, modelId)
  assert.equal(report.region, region)
  assert.equal(
    report.policyHash,
    policyHash,
    'Policy changed. Review the public text before refreshing it.',
  )
  assert.equal(report.stopReason, 'end_turn')
  assert.ok(report.tokens.input > 0 && report.tokens.output > 0)
  assert.ok(Number.isFinite(Date.parse(report.analyzedAt)))
  const r = report.result
  const checks = [
    ['contactDays', 'contactSource', 30, 'within 30 calendar days of delivery'],
    ['prepaidLabel', 'labelSource', true, 'prepaid return label at no cost'],
    [
      'refundStandardShipping',
      'shippingSource',
      true,
      'full price paid for the item and the original standard shipping charge',
    ],
    ['issueBusinessDays', 'issueSource', 5, 'within five business days'],
    ['replacementNeedsStock', 'stockSource', true, 'subject to stock'],
  ]
  assert.deepEqual(Object.keys(r).sort(), checks.flatMap(([value, cite]) => [value, cite]).sort())
  for (const [key, cite, value, quote] of checks) {
    assert.equal(r[key], value, 'Incorrect policy value for ' + key)
    const clause = policy.clauses.filter((c) => c.id === r[cite])
    assert.equal(clause.length, 1, 'Missing or ambiguous source for ' + key)
    assert.ok(clause[0].text.includes(quote), 'Unsupported citation for ' + key)
  }
  return r
}
async function run() {
  if (process.argv.length === 2) {
    const r = validate(JSON.parse(await readFile(reportURL, 'utf8')))
    console.log('Verified five policy values and their exact evidence clauses.', r)
    return
  }
  assert.deepEqual(process.argv.slice(2), ['--live'], 'Expected --live to make one model call')
  assert.equal(policyHash, reviewedHash, 'Only the reviewed, fictional public policy can be sent.')
  const { BedrockRuntimeClient, ConverseCommand } = await import('@aws-sdk/client-bedrock-runtime')
  const client = new BedrockRuntimeClient({ region, maxAttempts: 1 })
  try {
    const response = await client.send(
      new ConverseCommand({
        modelId,
        messages: [{ role: 'user', content: [{ text: instruction }] }],
        inferenceConfig: { maxTokens: 310, temperature: 0 },
      }),
      { abortSignal: AbortSignal.timeout(25000) },
    )
    const output = response.output.message.content
      .map((part) => part.text || '')
      .join('')
      .trim()
    const result = JSON.parse(output.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, ''))
    const report = {
      modelId,
      region,
      policyHash,
      analyzedAt: new Date().toISOString(),
      stopReason: response.stopReason,
      tokens: { input: response.usage.inputTokens, output: response.usage.outputTokens },
      result,
    }
    validate(report)
    await writeFile(reportURL, JSON.stringify(report, null, 2) + '\n')
    console.log(JSON.stringify(report, null, 2))
  } finally {
    client.destroy()
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  run().catch((e) => {
    console.error(e.name, e.message.slice(0, 550))
    process.exitCode = 1
  })
}

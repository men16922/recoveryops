import { BedrockRuntimeClient } from '@aws-sdk/client-bedrock-runtime'
import { createDatabaseConnector } from '@aws-amplifygen3/db-js'
import { Pool } from 'pg'
import { askModel } from '../../../lib/bedrock'
import { dailyCalls, readPolicy } from '../../../lib/reader-server'

export const dynamic = 'force-dynamic'
export const maxDuration = 30

// Built on first use: the integration variables do not exist while the app builds.
let bedrock: BedrockRuntimeClient | undefined
let pool: Promise<Pool> | undefined
const database = () =>
  (pool ??= createDatabaseConnector()
    .pgConfig()
    .then((config) => new Pool({ ...config, max: 2, connectionTimeoutMillis: 8000 }))
    .catch((error) => {
      pool = undefined
      throw error
    }))

// One row per UTC day holds a count. Nothing about the visitor or the policy is stored.
async function spend() {
  const { rowCount } = await (
    await database()
  ).query(
    `insert into public.ro_budget as b (day, calls) values ((now() at time zone 'utc')::date, 1)
     on conflict (day) do update set calls = b.calls + 1 where b.calls < $1 returning calls`,
    [dailyCalls],
  )
  return rowCount === 1
}

export function POST(request: Request) {
  return readPolicy(request, {
    spend,
    ask: (policy) => {
      bedrock ??= new BedrockRuntimeClient({ region: process.env.BEDROCK_REGION, maxAttempts: 1 })
      return askModel(bedrock, process.env.BEDROCK_MODEL_ID!, policy)
    },
  })
}

import type { Goal, Issue } from './order'
import evaluation from './policy-evaluation.json'

const codes: Record<Issue, string> = {
  size: 'SIZE_MISMATCH',
  item: 'WRONG_ITEM',
  missing: 'MISSING_ITEM',
  damaged: 'DAMAGED_ITEM',
}
export function connection(goal: Goal, issue: Issue = 'size') {
  return Object.freeze({ issue: codes[issue], stage: 'DELIVERED', request: goal })
}
// Compile a separate single-use worker. Only reviewed policy flags are built into its source.
// Exact enum values come from the build, not a customer field or a free-form model response.
export function workerSource(demo: boolean) {
  return `
let consumed=false;
const policy=${demo ? JSON.stringify(evaluation.result) : 'null'};
self.onmessage=({data})=>{
  const allowed=!consumed && data && typeof data==='object' && !Array.isArray(data) &&
   Object.keys(data).length===3 && ['issue','request','stage'].every(key=>Object.hasOwn(data,key)) &&
   ${demo ? "data.issue==='SIZE_MISMATCH'" : "['SIZE_MISMATCH','WRONG_ITEM','MISSING_ITEM','DAMAGED_ITEM'].includes(data.issue)"} && data.stage==='DELIVERED' &&
   (data.request==='REFUND'||data.request==='EXCHANGE');
  consumed=true;
  if(!allowed)self.postMessage('DENY');
  else if(!policy)self.postMessage(data.request==='REFUND'?'ASK_REFUND_TERMS':'ASK_EXCHANGE_TERMS');
  else if(!policy.prepaidLabel)self.postMessage('DENY');
  else if(data.request==='REFUND' && policy.refundStandardShipping)self.postMessage('LABEL_AND_ORIGINAL_SHIPPING');
  else if(data.request==='EXCHANGE' && policy.replacementNeedsStock)self.postMessage('LABEL_AND_STOCK');
  else self.postMessage('DENY');
  self.close();
}`
}
export function runAdvisor(
  demo: boolean,
  goal: Goal,
  issue: Issue,
  complete: (ok: boolean) => void,
) {
  const expected = demo
    ? goal === 'REFUND'
      ? 'LABEL_AND_ORIGINAL_SHIPPING'
      : 'LABEL_AND_STOCK'
    : goal === 'REFUND'
      ? 'ASK_REFUND_TERMS'
      : 'ASK_EXCHANGE_TERMS'
  let worker: Worker | undefined
  let url = ''
  let timer: number | undefined
  let closed = false
  function stop() {
    if (closed) return
    closed = true
    window.clearTimeout(timer)
    worker?.terminate()
    if (url) URL.revokeObjectURL(url)
  }
  function finish(ok: boolean) {
    if (closed) return
    stop()
    complete(ok)
  }
  try {
    url = URL.createObjectURL(new Blob([workerSource(demo)], { type: 'text/javascript' }))
    worker = new Worker(url)
    worker.onmessage = (e) => finish(e.data === expected)
    worker.onerror = (e) => {
      e.preventDefault()
      finish(false)
    }
    worker.onmessageerror = () => finish(false)
    timer = window.setTimeout(() => finish(false), 3000)
    worker.postMessage(connection(goal, issue))
  } catch {
    finish(false)
  }
  return stop
}

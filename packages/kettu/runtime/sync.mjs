import { randomUUID } from 'node:crypto'
import { renameSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { environment } from './src/local.ts'
import { loadPolicyStrict } from './src/policy.ts'
import { projectPath } from './src/episode.ts'
import { loadRegistry, planProjectSync, applyProjectSync } from './src/memory-store.ts'
import { createHindsightClient } from './src/hindsight.ts'

async function main() {
  const { values: flags, tokens } = parseArgs({
    options: {
      'dry-run': { type: 'boolean' },
      project: { type: 'string' },
      quiet: { type: 'boolean' },
      json: { type: 'boolean' },
    },
    tokens: true,
  })
  const filter = flags.project
  if (filter !== undefined && (!filter.trim() || tokens.filter(t => t.name === 'project').length !== 1))
    throw Error('Ambiguous project')
  const { workspace, policyPath, memoryDir } = environment()
  const policy = loadPolicyStrict(workspace, policyPath)
  const { projects, endpoint } = loadRegistry(memoryDir)
  const selected = Object.values(projects).filter(p =>
    p.status === 'active' && (!filter || filter === p.projectId ||
    resolve(workspace, filter) === p.workspacePath))
  if (!selected.length || (filter && selected.length !== 1))
    throw Error('Select one registered project or a nonempty active batch')
  for (const p of selected) {
    if (projects[p.projectId] !== p || projectPath(workspace, p.workspacePath) !== p.workspacePath)
      throw Error('Registry is outside the configured workspace')
  }
  const start = Date.now()
  const dryRun = !!flags['dry-run']
  // Only background ingestion needs the longer deadline. Interactive queries and
  // health checks keep their own deadlines. Never replay a timed-out POST here.
  const client = !dryRun && endpoint ? createHindsightClient(endpoint, { timeoutMs: 120000 }) : undefined
  const results = []
  let totalRetained = 0, totalDeleted = 0, totalUnchanged = 0
  for (const {projectId, bankId, label} of selected) {
    const row = {projectId, bankId, label}
    const t = Date.now()
    try {
      if (dryRun) {
        const plan = planProjectSync(memoryDir, projectId, policy)
        totalUnchanged += plan.unchanged
        results.push({...row, ok:true, dryRun, sourceRev:plan.sourceRev, unchanged:plan.unchanged,
          toRetain:plan.toRetain.length, toReplace:plan.toReplace.length,
          toRemove:plan.toRemove.length, ms:Date.now()-t})
      } else {
        const report = await applyProjectSync(memoryDir, projectId, policy, client)
        totalRetained += report.retained
        totalDeleted += report.deleted
        totalUnchanged += report.unchanged
        results.push({...row, ...report, ok:report.readbackOk && report.pendingCleanup===0,
          ms:Date.now()-t})
      }
    } catch {
      results.push({...row,ok:false,error:'sync_failed',ms:Date.now()-t})
    }
  }
  const summary = {at:new Date().toISOString(),dryRun,projects:results.length,
    failed:results.filter(x=>!x.ok).length,totalRetained,totalDeleted,totalUnchanged,
    elapsedMs:Date.now()-start,results}
  if (!filter && !dryRun) {
    const path = join(memoryDir,'last-autosync.json')
    const tmp = path+'.'+randomUUID()
    writeFileSync(tmp,JSON.stringify(summary,null,2)+'\n',{flag:'wx',mode:0o600})
    renameSync(tmp,path)
  }
  if (flags.json) console.log(JSON.stringify(summary))
  else if (!flags.quiet || summary.failed)
    console.log('botstack-memory-sync: projects=%d failed=%d retained=%d deleted=%d unchanged=%d',
      summary.projects,summary.failed,totalRetained,totalDeleted,totalUnchanged)
  if (summary.failed) process.exitCode = 1
}

main().catch(() => {
  const reason = 'Invalid sync arguments, workspace, registry, selection or storage'
  if (process.argv.includes('--json')) console.log(JSON.stringify({ok:false,error:reason}))
  else console.error(reason)
  process.exitCode = 1
})

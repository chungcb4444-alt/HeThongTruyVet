import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import {
  applyOperation,
  buildConnectedComponents,
  buildDynamicAlerts,
  deriveClusters,
  getAlerts,
  makeSampleData,
  migrateCase,
  migrateReport,
  scoreClusterRisk,
} from "../packages/domain/src/index.ts"

const fixturesDir = path.resolve("tests/fixtures")
const scoringFixture = JSON.parse(
  fs.readFileSync(path.join(fixturesDir, "scoring-clustering.json"), "utf8"),
)
const opsFixture = JSON.parse(
  fs.readFileSync(path.join(fixturesDir, "operations.json"), "utf8"),
)

const fixedNow = new Date(scoringFixture.fixedNowISO)
const baseState = opsFixture.inputs.baseState

const toJsonValue = (v) => JSON.parse(JSON.stringify(v))

// 1. Verify sample data + scoring + clustering + alerts parity against pre-refactor JSON
const sample = makeSampleData(fixedNow)
assert.deepEqual(toJsonValue(sample.reports.map(migrateReport)), baseState.reports)
assert.deepEqual(toJsonValue(sample.cases.map(migrateCase)), baseState.cases)

const cum1Reports = baseState.reports.filter((r) => r.cluster === "CUM-001")
const riskCum1 = scoreClusterRisk(cum1Reports, fixedNow)
assert.deepEqual(riskCum1, scoringFixture.riskCum1)

const derivedClusters = deriveClusters(
  baseState.reports,
  baseState.clusters,
  fixedNow,
)
assert.deepEqual(derivedClusters, scoringFixture.derivedClusters)

const alerts = buildDynamicAlerts(baseState.reports, derivedClusters, fixedNow)
assert.deepEqual(alerts, scoringFixture.alerts)
assert.deepEqual(
  getAlerts(baseState.reports, derivedClusters, fixedNow),
  scoringFixture.alerts,
)

const connectedComponents = buildConnectedComponents(baseState.reports)
assert.deepEqual(connectedComponents, scoringFixture.connectedComponents)

// 2. Verify every captured operation in operations.json against packages/domain applyOperation
const inputStatesByOp = {
  "report-accept": opsFixture.inputs.sWithPaNew,
  "receive-note": opsFixture.inputs.sAccepted,
  "receive-request": opsFixture.inputs.sAccepted,
  "receive-reject": opsFixture.inputs.sAccepted,
  "receive-transfer": opsFixture.inputs.sAccepted,
  supplement: opsFixture.inputs.sRequested,
  "extract-start": opsFixture.inputs.sTransferred,
  "extract-save": opsFixture.inputs.sExtracted,
  link: opsFixture.inputs.sSaved,
  unlink: opsFixture.inputs.sLinked,
  "proposal-reject": opsFixture.inputs.sSaved,
  "proposal-restore": opsFixture.inputs.sRejectedProp,
  "create-case": opsFixture.inputs.baseState,
  assign: opsFixture.inputs.sCaseCreated,
  "case-accept": opsFixture.inputs.sAssigned,
  work: opsFixture.inputs.sCaseAccepted,
  "source-request": opsFixture.inputs.sCaseAccepted,
  "source-receive": opsFixture.inputs.sSourceReq,
  "source-complete": opsFixture.inputs.sSourceRec,
  "message-save": opsFixture.inputs.sCaseAccepted,
  "message-submit": opsFixture.inputs.sMsgSaved,
  "message-receive": opsFixture.inputs.sMsgSub,
  "message-review": opsFixture.inputs.sMsgRec,
  "report-draft": opsFixture.inputs.sCaseAccepted,
  "report-submit": opsFixture.inputs.sDraft,
  "report-review": opsFixture.inputs.sSub,
  "account-update": opsFixture.inputs.baseState,
  "cluster-create": opsFixture.inputs.sSaved,
  "cluster-merge": opsFixture.inputs.sClusterCreated,
  "cluster-split": opsFixture.inputs.baseState,
}

let verifiedOps = 0
for (const [name, entry] of Object.entries(opsFixture.opResults)) {
  const inputState = structuredClone(inputStatesByOp[name])
  assert(inputState, `Missing input state mapping for ${name}`)
  const actual = applyOperation(
    inputState,
    entry.actorId,
    entry.op,
    opsFixture.fixedNowISO,
  )
  assert.deepEqual(
    toJsonValue(actual),
    entry.result,
    `Parity mismatch on operation: ${name}`,
  )
  verifiedOps++
}

// 3. Verify Invalid Date protection (never produces NaN)
assert.throws(
  () =>
    applyOperation(
      structuredClone(baseState),
      "phan.tich.demo",
      {
        type: "cluster-create",
        name: "Cụm lỗi ngày",
        reportIds: ["PA-001"],
      },
      "invalid-date-string",
    ),
  /không hợp lệ/,
)

assert.throws(
  () => scoreClusterRisk(cum1Reports, new Date("invalid")),
  /không hợp lệ/,
)

const badReportScore = scoreClusterRisk(
  [{ ...cum1Reports[0], receivedAt: "not-a-valid-date" }],
  fixedNow,
)
assert.equal(Number.isFinite(badReportScore.score), true)

console.log(
  JSON.stringify({
    result: "PASS",
    verifiedOperations: verifiedOps,
    checks: [
      "scoring-clustering-parity",
      "all-25-operation-types-parity",
      "invalid-date-guard-no-nan",
    ],
  }),
)

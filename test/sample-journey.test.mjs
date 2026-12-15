import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { advanceSampleJourney, canStartSampleJourney, SAMPLE_FOCUS_ID, SAMPLE_TARGET_ID, SAMPLE_RELATION_ID, sampleJourneyInstruction } from '../src/lib/sampleJourney.ts'

const demo = JSON.parse(await readFile(new URL('../examples/demo/topology.json', import.meta.url), 'utf8'))
const source = { kind: 'demo', display: '内置虚构样例', readonly: true, version: null }

function actualJourney(data = demo) {
  const eligible = canStartSampleJourney(source, data)
  let step = advanceSampleJourney('idle', { type: 'start' }, eligible)
  step = advanceSampleJourney(step, { type: 'select-relation', relationId: SAMPLE_RELATION_ID }, eligible)
  step = advanceSampleJourney(step, { type: 'expand-evidence', relationId: SAMPLE_RELATION_ID }, eligible)
  return advanceSampleJourney(step, { type: 'open-range', nodeId: SAMPLE_FOCUS_ID }, eligible)
}

test('bundled fictional task is eligible only when the source is demo', () => {
  assert.equal(canStartSampleJourney(source, demo), true)
  assert.equal(canStartSampleJourney({ ...source, kind: 'file-preview' }, demo), false)
  assert.equal(canStartSampleJourney({ ...source, kind: 'server' }, demo), false)
  assert.equal(canStartSampleJourney({ ...source, kind: 'unknown' }, demo), false)
})

test('requires both actual node IDs and the exact recorded relation endpoints', () => {
  for (const id of [SAMPLE_FOCUS_ID, SAMPLE_TARGET_ID]) {
    assert.equal(canStartSampleJourney(source, { ...demo, nodes: demo.nodes.filter((node) => node.id !== id) }), false)
  }
  assert.equal(canStartSampleJourney(source, { ...demo, relations: demo.relations.filter((relation) => relation.id !== SAMPLE_RELATION_ID) }), false)
  const wrongEndpoint = { ...demo, relations: demo.relations.map((relation) => relation.id === SAMPLE_RELATION_ID ? { ...relation, target: 'redis' } : relation) }
  assert.equal(canStartSampleJourney(source, wrongEndpoint), false)
  const reverse = { ...demo, relations: demo.relations.map((relation) => relation.id === SAMPLE_RELATION_ID ? { ...relation, source: SAMPLE_TARGET_ID, target: SAMPLE_FOCUS_ID } : relation) }
  assert.equal(canStartSampleJourney(source, reverse), false)
})

test('does not invent task objects in an empty or unrelated graph', () => {
  assert.equal(canStartSampleJourney(source, { nodes: [], relations: [] }), false)
  assert.equal(canStartSampleJourney(source, { nodes: [{ id: 'other' }], relations: [] }), false)
  assert.equal(advanceSampleJourney('idle', { type: 'start' }, false), 'idle')
})

test('progresses only on ordered clicks of the actual task relation', () => {
  const step = advanceSampleJourney('idle', { type: 'start' }, true)
  assert.equal(step, 'select-relation')
  assert.equal(advanceSampleJourney(step, { type: 'expand-evidence', relationId: SAMPLE_RELATION_ID }, true), step)
  assert.equal(advanceSampleJourney(step, { type: 'open-range', nodeId: SAMPLE_FOCUS_ID }, true), step)
  const selected = advanceSampleJourney(step, { type: 'select-relation', relationId: SAMPLE_RELATION_ID }, true)
  assert.equal(selected, 'read-evidence')
  assert.equal(advanceSampleJourney(selected, { type: 'open-range', nodeId: SAMPLE_FOCUS_ID }, true), selected)
  const expanded = advanceSampleJourney(selected, { type: 'expand-evidence', relationId: SAMPLE_RELATION_ID }, true)
  assert.equal(expanded, 'open-range')
  assert.equal(advanceSampleJourney(expanded, { type: 'open-range', nodeId: 'redis' }, true), expanded)
  assert.equal(actualJourney(), 'range-opened')
})

test('wrong relation cannot count as reading the task evidence', () => {
  assert.equal(advanceSampleJourney('select-relation', { type: 'select-relation', relationId: 'r-003' }, true), 'select-relation')
  assert.equal(advanceSampleJourney('read-evidence', { type: 'expand-evidence', relationId: 'r-003' }, true), 'read-evidence')
  assert.equal(advanceSampleJourney('open-range', { type: 'select-relation', relationId: 'r-003' }, true), 'select-relation')
})

test('normal viewing and dismissed guide never automatically progress', () => {
  for (const step of ['idle', 'dismissed']) {
    for (const event of [
      { type: 'select-node', nodeId: SAMPLE_FOCUS_ID },
      { type: 'select-relation', relationId: SAMPLE_RELATION_ID },
      { type: 'expand-evidence', relationId: SAMPLE_RELATION_ID },
      { type: 'open-range', nodeId: SAMPLE_FOCUS_ID },
    ]) assert.equal(advanceSampleJourney(step, event, true), step)
  }
})

test('guide can exit at every active stage without changing topology', () => {
  const before = JSON.stringify(demo)
  for (const step of ['idle', 'select-relation', 'read-evidence', 'open-range', 'range-opened']) {
    assert.equal(advanceSampleJourney(step, { type: 'dismiss' }, true), 'dismissed')
  }
  assert.equal(JSON.stringify(demo), before)
})

test('changing the object restarts the guide only through the explicit start action', () => {
  assert.equal(advanceSampleJourney('open-range', { type: 'select-node', nodeId: 'redis' }, true), 'idle')
  assert.equal(advanceSampleJourney('read-evidence', { type: 'select-node', nodeId: SAMPLE_FOCUS_ID }, true), 'select-relation')
  assert.equal(advanceSampleJourney('dismissed', { type: 'start' }, true), 'select-relation')
})

test('eligibility loss clears task state instead of labeling user data a demo', () => {
  assert.equal(advanceSampleJourney('open-range', { type: 'open-range', nodeId: SAMPLE_FOCUS_ID }, false), 'idle')
  assert.equal(advanceSampleJourney('read-evidence', { type: 'expand-evidence', relationId: SAMPLE_RELATION_ID }, false), 'idle')
})

test('range-opened is an interaction observation, not a completed or verified review', () => {
  const before = JSON.stringify(demo)
  const result = actualJourney()
  assert.equal(result, 'range-opened')
  assert.match(sampleJourneyInstruction(result), /候选仍需人工复核/)
  assert.doesNotMatch(sampleJourneyInstruction(result), /复核完成|发布安全|已经确认/)
  assert.equal(JSON.stringify(demo), before)
})

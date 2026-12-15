import test from 'node:test'
import assert from 'node:assert/strict'
import { getWorkbenchDataKey, readWorkbenchSession, rememberWorkbenchSession } from '../src/lib/workbenchSession.ts'
import { sampleJourneyInstruction } from '../src/lib/sampleJourney.ts'

const node = (id) => ({ id, name: id, description: '', category: 'application' })
const topology = () => ({
  nodes: [node('approval-api'), node('mysql'), node('other')],
  relations: [{ id: 'r-006', source: 'approval-api', target: 'mysql', relationType: 'depends_on' }],
})
const defaults = { focusId: 'approval-api', selectedId: null, expanded: false, journey: 'idle', view: 'graph' }
const reviewedUI = { focusId: 'approval-api', selectedId: 'r-006', expanded: true, journey: 'range-opened', view: 'list' }

test('returning with the exact topology object restores every workbench UI choice', () => {
  const data = topology()
  rememberWorkbenchSession(data, reviewedUI)
  assert.deepEqual(readWorkbenchSession(data, defaults), reviewedUI)
})

test('dismissed guide and a different focused object survive client navigation', () => {
  const data = topology()
  const context = { ...defaults, focusId: 'mysql', selectedId: 'r-006', expanded: true, journey: 'dismissed', view: 'list' }
  rememberWorkbenchSession(data, context)
  assert.deepEqual(readWorkbenchSession(data, defaults), context)
})

test('new preview object cannot inherit choices even with identical IDs, shape, or filename', () => {
  const firstPreview = topology()
  const secondPreview = topology()
  rememberWorkbenchSession(firstPreview, reviewedUI)
  assert.deepEqual(readWorkbenchSession(secondPreview, defaults), defaults)
  assert.notEqual(getWorkbenchDataKey(firstPreview), getWorkbenchDataKey(secondPreview))
  assert.deepEqual(readWorkbenchSession(firstPreview, defaults), reviewedUI)
})

test('object keys are stable for client navigation but change after resetting the data source', () => {
  const beforeReset = topology()
  assert.equal(getWorkbenchDataKey(beforeReset), getWorkbenchDataKey(beforeReset))
  rememberWorkbenchSession(beforeReset, reviewedUI)
  const afterReset = structuredClone(beforeReset)
  assert.notEqual(getWorkbenchDataKey(beforeReset), getWorkbenchDataKey(afterReset))
  assert.deepEqual(readWorkbenchSession(afterReset, defaults), defaults)
})

test('contexts are copied on input and output, so callers cannot mutate the stored UI', () => {
  const data = topology()
  const input = { ...reviewedUI }
  rememberWorkbenchSession(data, input)
  input.focusId = 'other'
  input.expanded = false
  const output = readWorkbenchSession(data, defaults)
  assert.deepEqual(output, reviewedUI)
  output.view = 'graph'
  assert.deepEqual(readWorkbenchSession(data, defaults), reviewedUI)
  const untouched = readWorkbenchSession(topology(), defaults)
  untouched.journey = 'dismissed'
  assert.equal(defaults.journey, 'idle')
})

test('cache contains only explicit UI fields and does not copy or mutate topology contents', () => {
  const data = topology()
  const before = JSON.stringify(data)
  rememberWorkbenchSession(data, { ...reviewedUI, topology: data, sourceFileContent: 'not a UI field' })
  const restored = readWorkbenchSession(data, defaults)
  assert.deepEqual(Object.keys(restored).sort(), ['expanded', 'focusId', 'journey', 'selectedId', 'view'])
  assert.equal(JSON.stringify(data), before)
})

test('invalid cached focus falls back instead of inventing an object', () => {
  const data = topology()
  rememberWorkbenchSession(data, { ...reviewedUI, focusId: 'missing' })
  assert.deepEqual(readWorkbenchSession(data, defaults), defaults)
})

test('invalid or unrelated relation cannot restore an expanded evidence rack', () => {
  const data = topology()
  rememberWorkbenchSession(data, { ...reviewedUI, selectedId: 'missing' })
  assert.equal(readWorkbenchSession(data, defaults).selectedId, null)
  assert.equal(readWorkbenchSession(data, defaults).expanded, false)
  rememberWorkbenchSession(data, { ...reviewedUI, focusId: 'other' })
  assert.equal(readWorkbenchSession(data, defaults).selectedId, null)
  assert.equal(readWorkbenchSession(data, defaults).expanded, false)
})

test('opening the evidence is described as an observed expansion, never as a finished reading', () => {
  const instruction = sampleJourneyInstruction('open-range')
  assert.match(instruction, /已展开/)
  assert.match(instruction, /请阅读/)
  assert.doesNotMatch(instruction, /已读|读完|完成复核|已经核实/)
})

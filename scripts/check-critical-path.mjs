import assert from 'node:assert/strict'
import { analyseSchedule, scheduleChange, scheduleDate } from '../src/services/scheduleEngine.js'

const calendar={working_days:'1,2,3,4,5',holidays:'',hours_per_day:8}
const task=(id,hours=8)=>({id,title:id,start_date:'2026-01-05',work_hours:hours})
const link=(id,from,to,type='FS',lag=0)=>({id,predecessor_task_id:from,task_id:to,dependency_type:type,lag_days:lag})

const linear=analyseSchedule([task('A',24),task('B',16)],[link('AB','A','B')],calendar)
assert.deepEqual(linear.tasks.filter(row=>row.critical).map(row=>row.id),['A','B'])
assert.equal(scheduleDate(linear.tasks.find(row=>row.id==='B').calcStart),'2026-01-08')
assert.equal(linear.criticalPathCount,1)

const parallel=analyseSchedule(
  [task('A',8),task('B',24),task('C',8),task('D',8)],
  [link('AB','A','B'),link('AC','A','C'),link('BD','B','D'),link('CD','C','D')],calendar,
)
assert.equal(parallel.tasks.find(row=>row.id==='C').critical,false)
assert.equal(parallel.tasks.find(row=>row.id==='C').totalFloat,2)
assert.deepEqual(parallel.tasks.filter(row=>row.critical).map(row=>row.id),['A','B','D'])

const relations=analyseSchedule(
  [task('A',24),task('SS',8),task('FF',8),task('SF',8)],
  [link('ss','A','SS','SS',1),link('ff','A','FF','FF'),link('sf','A','SF','SF',2)],calendar,
)
assert.equal(scheduleDate(relations.tasks.find(row=>row.id==='SS').calcStart),'2026-01-06')
assert.equal(scheduleDate(relations.tasks.find(row=>row.id==='FF').calcStart),'2026-01-07')
assert.equal(scheduleDate(relations.tasks.find(row=>row.id==='SF').calcStart),'2026-01-06')

const equalPaths=analyseSchedule(
  [task('A'),task('B'),task('C'),task('D')],
  [link('AB','A','B'),link('AC','A','C'),link('BD','B','D'),link('CD','C','D')],calendar,
)
assert.equal(equalPaths.criticalPathCount,2)
assert.equal(equalPaths.tasks.every(row=>row.critical),true)

const delayed=analyseSchedule(
  [task('A'),task('B',16),task('C'),task('D')],
  [link('AB','A','B'),link('AC','A','C'),link('BD','B','D'),link('CD','C','D')],calendar,
)
const change=scheduleChange(equalPaths,delayed)
assert.ok(change)
assert.equal(change.finishShift,1)
assert.deepEqual(change.left,['C'])

const cycle=analyseSchedule([task('A'),task('B')],[link('AB','A','B'),link('BA','B','A')],calendar)
assert.deepEqual(new Set(cycle.cycleTaskIds),new Set(['A','B']))
assert.equal(cycle.tasks.some(row=>row.critical),false)

console.log('Critical path engine: OK')

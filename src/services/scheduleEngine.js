const MS=86400000

const dateOnly=value=>{
  if(!value)return null
  const [year,month,day]=String(value).slice(0,10).split('-').map(Number)
  if(!year||!month||!day)return null
  return new Date(year,month-1,day)
}

export const scheduleDate=date=>`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`
const shiftCalendarDay=(date,amount)=>new Date(date.getFullYear(),date.getMonth(),date.getDate()+amount)

export function scheduleCalendar(calendar){
  return {
    working:new Set(String(calendar?.working_days||'1,2,3,4,5').split(',').map(Number).filter(value=>value>=0&&value<=6)),
    holidays:new Set(String(calendar?.holidays||'').split(/[\s,;]+/).filter(Boolean)),
    hours:Number(calendar?.hours_per_day)||8,
  }
}

export function isScheduleWorkingDay(date,rules){return rules.working.has(date.getDay())&&!rules.holidays.has(scheduleDate(date))}

function nextWorkingDay(date,rules,direction=1){
  let result=new Date(date),guard=0
  while(!isScheduleWorkingDay(result,rules)&&guard++<740)result=shiftCalendarDay(result,direction)
  return result
}

function moveWorkingDays(date,count,rules){
  let result=nextWorkingDay(date,rules,count<0?-1:1),remaining=Math.abs(Number(count)||0),direction=count<0?-1:1
  while(remaining>0&&Math.abs(remaining)<20000){result=shiftCalendarDay(result,direction);if(isScheduleWorkingDay(result,rules))remaining--}
  return result
}

function workingDayDistance(from,to,rules){
  const start=nextWorkingDay(from,rules,to<from?-1:1),end=nextWorkingDay(to,rules,to<from?-1:1)
  if(scheduleDate(start)===scheduleDate(end))return 0
  const direction=end>start?1:-1
  let cursor=new Date(start),count=0,guard=0
  while((direction>0?cursor<end:cursor>end)&&guard++<20000){cursor=shiftCalendarDay(cursor,direction);if(isScheduleWorkingDay(cursor,rules))count+=direction}
  return count
}

function durationOf(task,rules){
  if(task.is_milestone)return 0
  const start=dateOnly(task.start_date),end=dateOnly(task.due_date)
  if(start&&end&&end>=start){
    let cursor=new Date(start),total=0,guard=0
    while(cursor<=end&&guard++<20000){if(isScheduleWorkingDay(cursor,rules))total++;cursor=shiftCalendarDay(cursor,1)}
    return Math.max(1,total)
  }
  return Math.max(1,Math.ceil((Number(task.work_hours)||rules.hours)/rules.hours))
}

export function normaliseScheduleDependencies(tasks,links=[]){
  const result=[...links]
  tasks.forEach(task=>{
    if(task.predecessor_id&&!result.some(link=>link.task_id===task.id&&link.predecessor_task_id===task.predecessor_id)){
      result.push({id:`legacy-${task.id}`,task_id:task.id,predecessor_task_id:task.predecessor_id,dependency_type:task.dependency_type||'FS',lag_days:Number(task.lag_days)||0,legacy:true})
    }
  })
  return result
}

const constraintOffset=(type,predecessorDuration,successorDuration,lag)=>{
  if(type==='SS')return lag
  if(type==='FF')return predecessorDuration+lag-successorDuration
  if(type==='SF')return lag-successorDuration
  return predecessorDuration+lag
}

function topologicalOrder(tasks,links){
  const ids=new Set(tasks.map(task=>task.id)),incoming=new Map(tasks.map(task=>[task.id,0])),outgoing=new Map(tasks.map(task=>[task.id,[]]))
  links.forEach(link=>{if(!ids.has(link.task_id)||!ids.has(link.predecessor_task_id))return;incoming.set(link.task_id,(incoming.get(link.task_id)||0)+1);outgoing.get(link.predecessor_task_id).push(link.task_id)})
  const queue=tasks.filter(task=>incoming.get(task.id)===0).map(task=>task.id),order=[]
  while(queue.length){const id=queue.shift();order.push(id);for(const next of outgoing.get(id)||[]){incoming.set(next,incoming.get(next)-1);if(incoming.get(next)===0)queue.push(next)}}
  const cycles=tasks.map(task=>task.id).filter(id=>!order.includes(id))
  return {order:[...order,...cycles],cycles:new Set(cycles)}
}

function criticalPathCount(tasks,links){
  const criticalIds=new Set(tasks.filter(task=>task.critical).map(task=>task.id))
  const criticalLinks=links.filter(link=>link.critical&&criticalIds.has(link.predecessor_task_id)&&criticalIds.has(link.task_id))
  const incoming=new Map([...criticalIds].map(id=>[id,0])),outgoing=new Map([...criticalIds].map(id=>[id,[]]))
  criticalLinks.forEach(link=>{incoming.set(link.task_id,(incoming.get(link.task_id)||0)+1);outgoing.get(link.predecessor_task_id)?.push(link.task_id)})
  const memo=new Map()
  const count=id=>{if(memo.has(id))return memo.get(id);const next=outgoing.get(id)||[];const value=next.length?next.reduce((sum,target)=>sum+count(target),0):1;memo.set(id,value);return value}
  const roots=[...criticalIds].filter(id=>(incoming.get(id)||0)===0)
  return roots.length?Math.min(999,roots.reduce((sum,id)=>sum+count(id),0)):0
}

export function analyseSchedule(tasks=[],dependencies=[],calendar=null){
  const rows=tasks.filter(task=>task?.id),rules=scheduleCalendar(calendar),links=normaliseScheduleDependencies(rows,dependencies)
  if(!rows.length)return {tasks:[],links,rules,projectStart:null,projectEnd:null,criticalPathCount:0,cycleTaskIds:[]}
  const starts=rows.map(task=>dateOnly(task.start_date)).filter(Boolean)
  const anchor=nextWorkingDay(starts.length?new Date(Math.min(...starts)):new Date(),rules)
  const byId=new Map(rows.map(task=>[task.id,{...task,duration:durationOf(task,rules)}]))
  const validLinks=links.filter(link=>byId.has(link.task_id)&&byId.has(link.predecessor_task_id))
  const {order,cycles}=topologicalOrder(rows,validLinks)
  const incoming=id=>validLinks.filter(link=>link.task_id===id),outgoing=id=>validLinks.filter(link=>link.predecessor_task_id===id)
  const computed=new Map()

  for(const id of order){
    const task=byId.get(id),ownDate=nextWorkingDay(dateOnly(task.start_date)||anchor,rules),ownStart=workingDayDistance(anchor,ownDate,rules)
    let earlyStart=ownStart
    for(const link of incoming(id)){
      const predecessor=computed.get(link.predecessor_task_id);if(!predecessor)continue
      const offset=constraintOffset(link.dependency_type||'FS',predecessor.duration,task.duration,Number(link.lag_days)||0)
      earlyStart=Math.max(earlyStart,predecessor.earlyStart+offset)
    }
    computed.set(id,{...task,earlyStart,earlyFinish:earlyStart+task.duration,cycle:cycles.has(id)})
  }

  const projectFinish=Math.max(...[...computed.values()].map(task=>task.earlyFinish))
  for(const id of [...order].reverse()){
    const task=computed.get(id)
    if(task.cycle){task.lateStart=task.earlyStart;task.lateFinish=task.earlyFinish;task.totalFloat=0;continue}
    let lateStart=projectFinish-task.duration
    const successors=outgoing(id).filter(link=>!cycles.has(link.task_id))
    if(successors.length){
      lateStart=Math.min(...successors.map(link=>{
        const successor=computed.get(link.task_id)
        const offset=constraintOffset(link.dependency_type||'FS',task.duration,successor.duration,Number(link.lag_days)||0)
        return successor.lateStart-offset
      }))
    }
    task.lateStart=lateStart;task.lateFinish=lateStart+task.duration;task.totalFloat=Math.max(0,lateStart-task.earlyStart)
  }

  for(const task of computed.values()){
    const successorSlack=outgoing(task.id).map(link=>{
      const successor=computed.get(link.task_id),offset=constraintOffset(link.dependency_type||'FS',task.duration,successor.duration,Number(link.lag_days)||0)
      return successor.earlyStart-(task.earlyStart+offset)
    })
    task.freeFloat=Math.max(0,successorSlack.length?Math.min(...successorSlack):projectFinish-task.earlyFinish)
    task.critical=!task.cycle&&task.totalFloat===0
    task.calcStart=moveWorkingDays(anchor,task.earlyStart,rules)
    task.calcEnd=task.is_milestone?task.calcStart:moveWorkingDays(task.calcStart,Math.max(0,task.duration-1),rules)
    task.latestStart=moveWorkingDays(anchor,task.lateStart,rules)
    task.latestEnd=task.is_milestone?task.latestStart:moveWorkingDays(task.latestStart,Math.max(0,task.duration-1),rules)
  }

  const enrichedLinks=links.map(link=>{
    const predecessor=computed.get(link.predecessor_task_id),successor=computed.get(link.task_id)
    if(!predecessor||!successor)return {...link,critical:false}
    const offset=constraintOffset(link.dependency_type||'FS',predecessor.duration,successor.duration,Number(link.lag_days)||0)
    const driving=successor.earlyStart===predecessor.earlyStart+offset
    return {...link,driving,critical:driving&&predecessor.critical&&successor.critical}
  })
  const resultTasks=order.map(id=>computed.get(id)).sort((a,b)=>String(a.wbs_code||'').localeCompare(String(b.wbs_code||''),undefined,{numeric:true})||String(a.title||'').localeCompare(String(b.title||'')))
  return {
    tasks:resultTasks,
    links:enrichedLinks,
    rules,
    projectStart:anchor,
    projectEnd:moveWorkingDays(anchor,Math.max(0,projectFinish-1),rules),
    criticalPathCount:criticalPathCount(resultTasks,enrichedLinks),
    cycleTaskIds:[...cycles],
  }
}

export function scheduleChange(previous,next){
  if(!previous?.tasks?.length||!next?.tasks?.length)return null
  const before=new Set(previous.tasks.filter(task=>task.critical).map(task=>task.id)),after=new Set(next.tasks.filter(task=>task.critical).map(task=>task.id))
  const entered=[...after].filter(id=>!before.has(id)),left=[...before].filter(id=>!after.has(id))
  const finishShift=previous.projectEnd&&next.projectEnd?Math.round((next.projectEnd-previous.projectEnd)/MS):0
  if(!entered.length&&!left.length&&!finishShift)return null
  return {entered,left,finishShift,previousEnd:previous.projectEnd,nextEnd:next.projectEnd}
}

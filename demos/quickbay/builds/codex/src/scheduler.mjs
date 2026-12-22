import {BAYS, SHOP_HOURS, SERVICES, getBayById, getServiceById, getValidStartTimes, shiftIsoDate} from './catalog.mjs'

export const ACTIVE_STATUSES = Object.freeze(['scheduled','checked-in','in-bay','ready'])
export const TERMINAL_STATUSES = Object.freeze(['completed','no-show','cancelled'])
export const ALL_STATUSES = Object.freeze([...ACTIVE_STATUSES,...TERMINAL_STATUSES])
export const ALLOWED_TRANSITIONS = Object.freeze({
  scheduled: Object.freeze(['checked-in','no-show','cancelled']),
  'checked-in': Object.freeze(['in-bay','scheduled','no-show','cancelled']),
  'in-bay': Object.freeze(['ready','checked-in','cancelled']),
  ready: Object.freeze(['completed','in-bay']),
  completed: Object.freeze([]), 'no-show': Object.freeze([]), cancelled: Object.freeze([])
})
export const getNextPrimaryStatus = status => ACTIVE_STATUSES.includes(status) ? ALLOWED_TRANSITIONS[status][0] : null
export const canTransitionStatus = (from,to) => ACTIVE_STATUSES.includes(from) && ALLOWED_TRANSITIONS[from].includes(to)
const active = a => ACTIVE_STATUSES.includes(a.status)
const digits = phone => phone.replace(/\D/g,'')
const text = (v,min,max) => typeof v === 'string' && v.trim().length >= min && v.length <= max
const {openMin,closeMin,incrementMin} = SHOP_HOURS

const messages = {
  'invalid-input':'Choose a valid date, bay, service, status and time.',
  'invalid-increment':'Choose a 15-minute start time.',
  'out-of-hours':'Choose a time that fits within shop hours.',
  overlap:'This booking overlaps another appointment.',
  'bay-occupied':'Mark the current vehicle ready before moving another into this bay.'
}
function slotError({date,bayId,startMin,status='scheduled'},duration) {
  if (!getBayById(bayId) || !Number.isInteger(startMin) || !Number.isInteger(duration)
      || duration <= 0 || !ALL_STATUSES.includes(status)) return 'invalid-input'
  try { shiftIsoDate(date,0) } catch { return 'invalid-input' }
  if (startMin % incrementMin) return 'invalid-increment'
  if (startMin < openMin || startMin + duration > closeMin) return 'out-of-hours'
  return null
}

export function validateAppointmentInput(a) {
  if (!a) return {valid:false,errors:['Missing appointment.']}
  const errors = []
  const reason = slotError(a,getServiceById(a.serviceId)?.durationMin)
  if (reason) errors.push(messages[reason])
  if (!text(a.customerName,1,80)) errors.push('Enter a name up to 80 characters.')
  if (!text(a.customerPhone,7,20) || digits(a.customerPhone).length < 7 || /[^0-9+().\s-]/.test(a.customerPhone)) {
    errors.push('Enter at least seven phone digits in up to 20 characters.')
  }
  if (!Number.isInteger(a.vehicleYear) || a.vehicleYear < 1950 || a.vehicleYear > 2035) errors.push('Enter a year from 1950 to 2035.')
  if (!text(a.vehicleMake,1,40) || !text(a.vehicleModel,1,40)) errors.push('Enter make and model, up to 40 characters each.')
  if (a.licensePlate !== undefined && !text(a.licensePlate,0,16)) errors.push('Use up to 16 plate characters.')
  if (a.notes !== undefined && !text(a.notes,0,280)) errors.push('Use up to 280 note characters.')
  return {valid: !errors.length,errors}
}

const overlaps = (a,b) => a.startMin < b.startMin+b.durationMin && b.startMin < a.startMin+a.durationMin
const occupied = (a,b) => a.status === 'in-bay' && b.status === 'in-bay'
const sameBay = (a,b) => a.date === b.date && a.bayId === b.bayId
const conflict = (reason,conflicts=[]) => ({hasConflict:!!reason,reason,conflicts,message:messages[reason] || ''})

export function detectBayConflict(rows,candidate={},opts={}) {
  const a = {...candidate}
  if (a.serviceId !== undefined) a.durationMin = getServiceById(a.serviceId)?.durationMin
  const error = slotError(a,a.durationMin)
  if (error || TERMINAL_STATUSES.includes(a.status)) return conflict(error)
  const others = rows.filter(b => sameBay(a,b) && active(b) && (!a.id || b.id !== a.id) && (!opts.excludeId || b.id !== opts.excludeId))
  const inside = others.filter(b => occupied(a,b))
  if (inside.length) return conflict('bay-occupied',inside)
  const matches = others.filter(b => overlaps(a,b))
  return conflict(matches.length ? 'overlap' : null,matches)
}

export function validateScheduleInvariants(rows) {
  const errors = []
  const groups = new Map()
  for (const a of rows.filter(active)) {
    const key = a.date + '/' + a.bayId
    const prior = groups.get(key) || []
    for (const b of prior) {
      if (overlaps(a,b)) errors.push(key + ' overlap: ' + a.id + ', ' + b.id)
      if (occupied(a,b)) errors.push(key + ' occupied: ' + a.id + ', ' + b.id)
    }
    prior.push(a)
    groups.set(key,prior)
  }
  return {valid: !errors.length,errors}
}

export function findNextOpenSlots(rows,query) {
  const {date,bayId,preferredStartMin=openMin,id,status='scheduled',serviceId} = query
  const durationMin = serviceId === undefined ? query.durationMin : getServiceById(serviceId)?.durationMin
  const bays = BAYS.map(b => b.id).sort((a,b) => Number(b===bayId)-Number(a===bayId))
  if (slotError({date,bayId:bayId ?? bays[0],status,startMin:openMin},durationMin)) return []
  const later = [], earlier = []
  const times = getValidStartTimes(durationMin)
  for (const bay of bays) {
    const others = rows.filter(b => b.date === date && b.bayId === bay && active(b) && (!id || b.id !== id))
    if (others.some(b => occupied(b,{status}))) continue
    for (const startMin of times) {
      if (others.some(b => overlaps(b,{startMin,durationMin}))) continue
      const group = startMin >= preferredStartMin ? later : earlier
      group.push({date,bayId:bay,startMin,endMin:startMin+durationMin,sameBay:bay===bayId})
    }
  }
  return later.concat(earlier)
}
export const findNextOpenSlot = (rows,query) => findNextOpenSlots(rows,query)[0] ?? null

function save(rows,old,appointment) {
  const issue = detectBayConflict(rows,appointment)
  if (issue.hasConflict) return {ok:false,error:issue.message,reason:issue.reason,conflict:issue}
  const appointments = old ? rows.map(a => a === old ? appointment : a) : [...rows,appointment]
  return {ok:true,appointments,appointment}
}

const invalidStage = () => ({ok:false,error:'This stage change is unavailable.',reason:'invalid-transition',conflict:null})
export function transitionAppointmentStatus(rows,id,status,nowIso=new Date().toISOString()) {
  const old = rows.find(a => a.id === id)
  if (!old || !canTransitionStatus(old.status,status)) return invalidStage()
  return save(rows,old,{...old,status,updatedAt:nowIso})
}

const newId = () => 'apt-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2,6)

export function upsertAppointment(rows,draft,nowIso=new Date().toISOString(),opts={}) {
  const {errors} = validateAppointmentInput(draft)
  if (errors.length) return {ok:false,error:errors.join(' '),conflict:null}
  const old = rows.find(a => a.id === draft.id)
  const status = draft.status ?? old?.status ?? 'scheduled'
  if (old ? status !== old.status && !canTransitionStatus(old.status,status)
          : draft.id || !['scheduled','checked-in'].includes(status)) return invalidStage()
  const generate = typeof opts === 'function' ? opts : opts.idGenerator ?? newId
  const id = old?.id ?? generate()
  if (!old && (!id || rows.some(a => a.id === id))) return {ok:false,error:'Duplicate appointment ID.',conflict:null}
  const {durationMin,priceUsd:catalogPrice} = getServiceById(draft.serviceId)
  const priceUsd = old?.status === 'completed' && old.serviceId === draft.serviceId
    ? old.priceUsd : catalogPrice
  const appointment = {
    ...draft,id,status,durationMin,priceUsd,customerName:draft.customerName.trim(),
    vehicleMake:draft.vehicleMake.trim(),vehicleModel:draft.vehicleModel.trim(),
    licensePlate:draft.licensePlate ?? '',notes:draft.notes ?? '',
    createdAt:old?.createdAt ?? nowIso,updatedAt:nowIso
  }
  return save(rows,old,appointment)
}

const compare = (a,b) => a === b ? 0 : a < b ? -1 : 1
const order = (a,b) => compare(a.date,b.date) || a.startMin-b.startMin || compare(a.bayId,b.bayId) || compare(a.id,b.id)
const vehicle = a => [a.vehicleYear,a.vehicleMake,a.vehicleModel].join(' ')
const match = (filter,value) => !filter || filter === 'all' || filter === value

export function filterQueue(rows,{date,search='',bayId,status,serviceId}={}) {
  const query = search.trim().toLowerCase()
  return rows.filter(a => {
    if ((date && date !== a.date) || !match(bayId,a.bayId) || !match(status,a.status) || !match(serviceId,a.serviceId)) return false
    return !query || [a.customerName,a.customerPhone,digits(a.customerPhone),vehicle(a),a.licensePlate,a.notes,
      getServiceById(a.serviceId).name].some(v => v?.toLowerCase().includes(query))
  }).sort(order)
}

export function getBayBoardSnapshot(rows,date) {
  const day = filterQueue(rows,{date})
  return BAYS.map(bay => {
    const list = day.filter(a => a.bayId === bay.id)
    const stage = status => list.filter(a => a.status === status)
    return {
      bay,activeInBay:stage('in-bay')[0] ?? null,readyVehicle:stage('ready')[0] ?? null,
      waitingQueue:stage('checked-in'),upcomingQueue:stage('scheduled'),
      completedCount:stage('completed').length,totalCount:list.length
    }
  })
}

function earliest(rows,date,serviceId) {
  return findNextOpenSlots(rows,{date,serviceId}).sort((a,b) => a.startMin-b.startMin)[0] ?? null
}
const sum = rows => rows.reduce((total,a) => total + a.priceUsd,0)
export function computeDailyKpis(rows,date) {
  const day = rows.filter(a => a.date === date)
  const count = status => day.filter(a => a.status === status).length
  return {
    date,totalBooked:day.length,activeCount:day.filter(active).length,
    scheduledCount:count('scheduled'),checkedInCount:count('checked-in'),inBayCount:count('in-bay'),
    readyCount:count('ready'),completedCount:count('completed'),noShowCount:count('no-show'),
    cancelledCount:count('cancelled'),baysOccupied:count('in-bay'),totalBays:BAYS.length,
    completedRevenueUsd:sum(day.filter(a => a.status === 'completed')),
    projectedRevenueUsd:sum(day.filter(a => active(a) || a.status === 'completed')),
    nextOpenSlot:earliest(day,date,SERVICES[0].id)
  }
}

const plate = value => (value ?? '').toUpperCase().replace(/[\s-]/g,'')
const name = a => a.customerName?.trim().toLowerCase()
export function getCustomerVehicleHistory(rows,target) {
  const tag = plate(target.licensePlate)
  const phone = digits(target.customerPhone ?? '')
  const customer = name(target)
  const appointments = rows.filter(a =>
    (tag && tag === plate(a.licensePlate)) || (phone.length >= 7 && phone === digits(a.customerPhone))
    || (customer && customer === name(a))).sort((a,b) => order(b,a))
  const completed = appointments.filter(a => a.status === 'completed')
  const recent = appointments[0]
  return {
    customerName:target.customerName ?? recent?.customerName,customerPhone:target.customerPhone ?? recent?.customerPhone,
    vehicles:[...new Set(appointments.map(a => [vehicle(a),a.licensePlate].filter(Boolean).join(' · ')))],
    visitCount:appointments.length,completedCount:completed.length,totalSpendUsd:sum(completed),
    lastVisitDate:recent?.date ?? null,lastServiceId:recent?.serviceId ?? null,appointments
  }
}

export function buildReturnVisitDraft(rows,target,date) {
  const history = getCustomerVehicleHistory(rows,target)
  const {customerName,customerPhone,vehicleYear,vehicleMake,vehicleModel,licensePlate} =
    target.vehicleMake ? target : history.appointments[0] ?? target
  const serviceId = history.lastServiceId ?? target.serviceId
  const slot = earliest(rows,date,serviceId)
  return {
    customerName,customerPhone,vehicleYear,vehicleMake,vehicleModel,licensePlate,serviceId,
    date,bayId:slot?.bayId ?? BAYS[0].id,startMin:slot?.startMin ?? null,status:'scheduled',notes:''
  }
}

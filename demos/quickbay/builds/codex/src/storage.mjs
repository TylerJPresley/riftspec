import {createSampleAppointments,getServiceById} from './catalog.mjs'
import {ALL_STATUSES,validateAppointmentInput,validateScheduleInvariants} from './scheduler.mjs'

export const STORAGE_KEY = 'quickbay-admin:v1'
export const SCHEMA_VERSION = 1
export const MAX_IMPORT_BYTES = 65536
export const MAX_APPOINTMENTS = 250
const fields = [
  'id','date','bayId','serviceId','startMin','durationMin','priceUsd','status',
  'customerName','customerPhone','vehicleYear','vehicleMake','vehicleModel',
  'licensePlate','notes','createdAt','updatedAt'
]
const fail = error => ({ok:false,error})
const record = obj => obj && typeof obj === 'object' && Object.getPrototypeOf(obj) === Object.prototype
const nonblank = v => typeof v === 'string' && v.trim().length > 0

function rejectUnsafe(key,value) {
  if (['__proto__','prototype','constructor'].includes(key)) throw new Error('Forbidden field')
  return value
}

function sanitize(input) {
  if (!record(input) || input.version !== SCHEMA_VERSION || !Array.isArray(input.appointments)) {
    return fail('Select a QuickBay version 1 backup.')
  }
  if (input.appointments.length > MAX_APPOINTMENTS) return fail('Schedules can contain up to 250 appointments.')
  const ids = new Set()
  const appointments = []
  for (const raw of input.appointments) {
    if (!record(raw)) return fail('An appointment is malformed.')
    const a = {}
    for (const key of fields) {
      if (!Object.hasOwn(raw,key)) continue
      const value = raw[key]
      a[key] = typeof value === 'string' ? value.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g,'') : value
    }
    if (!nonblank(a.id) || ids.has(a.id)) return fail('Each appointment needs a unique ID.')
    ids.add(a.id)
    if (!ALL_STATUSES.includes(a.status)) return fail('Unknown appointment status.')
    const {errors} = validateAppointmentInput(a)
    if (errors.length) return fail(errors.join(' '))
    const service = getServiceById(a.serviceId)
    if (a.status !== 'completed') {
      if (a.durationMin === undefined) a.durationMin = service.durationMin
      if (a.priceUsd === undefined) a.priceUsd = service.priceUsd
    }
    if (a.durationMin !== service.durationMin || !Number.isFinite(a.priceUsd) || a.priceUsd < 0 ||
        (a.status !== 'completed' && a.priceUsd !== service.priceUsd)) return fail('Check appointment duration and price.')
    if (![a.createdAt,a.updatedAt].every(v => nonblank(v) && Number.isFinite(Date.parse(v)))) {
      return fail('Check appointment timestamps.')
    }
    appointments.push({licensePlate:'',notes:'',...a})
  }
  const check = validateScheduleInvariants(appointments)
  if (!check.valid) return fail(check.errors[0])
  return {ok:true,state:{version:SCHEMA_VERSION,appointments}}
}

function decode(raw) {
  try {
    return sanitize(JSON.parse(raw,rejectUnsafe))
  } catch {
    return fail('Invalid or unsafe JSON. Choose a QuickBay backup.')
  }
}

export const createInitialState = date => ({version:SCHEMA_VERSION,appointments:createSampleAppointments(date)})
const adapter = opts => Object.hasOwn(opts,'storage') ? opts.storage : globalThis.localStorage
const memory = state => ({
  state,health:'memory-only',notice:'Browser storage is unavailable. Export a backup before leaving this page.'
})

function persist(state,opts) {
  try {
    adapter(opts).setItem(STORAGE_KEY,JSON.stringify(state))
    return {state,health:'available',notice:null}
  } catch {
    return memory(state)
  }
}

export function loadState(date,opts={}) {
  let raw
  try {
    raw = adapter(opts).getItem(STORAGE_KEY)
  } catch {
    return memory(createInitialState(date))
  }
  if (raw != null) {
    const result = decode(raw)
    if (result.ok) return {state:result.state,health:'available',notice:null}
  }
  const saved = persist(createInitialState(date),opts)
  if (saved.health === 'memory-only') return saved
  return raw == null ? {...saved,health:'seeded'} : {
    ...saved,health:'recovered',notice:'The stored schedule was unreadable. A fresh sample day has been restored.'
  }
}

export function saveState(state,opts={}) {
  const result = sanitize(state)
  return result.ok ? persist(result.state,opts) : result
}

export function saveAppointments(state,appointments,opts={}) {
  return saveState({version:state.version,appointments},opts)
}

export function exportStateJson(state) {
  return JSON.stringify({version:SCHEMA_VERSION,appointments:state.appointments},null,2)
}

export function importStateJson(raw,opts={}) {
  if (typeof raw !== 'string') return fail('Select a JSON file.')
  if (new TextEncoder().encode(raw).length > MAX_IMPORT_BYTES) return fail('Choose a backup of 64 KB or less.')
  const result = decode(raw)
  if (!result.ok) return result
  const saved = persist(result.state,opts)
  return {ok:true,...saved,warnings:saved.notice ? [saved.notice] : []}
}

export function resetState(date,opts={}) {
  if (opts.confirmed !== true) return {reset:false,state:opts.currentState}
  return {reset:true,...persist(createInitialState(date),opts)}
}

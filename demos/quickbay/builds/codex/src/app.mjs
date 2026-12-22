import {el, sanitizeTelHref} from './dom.mjs'
import {
  getBays, getBayById, getServiceById, getServices, getShopHours, getShopMeta,
  formatMinutes as time, formatTime24, getValidStartTimes, shiftIsoDate
} from './catalog.mjs'
import {
  ALL_STATUSES, ALLOWED_TRANSITIONS, getNextPrimaryStatus, filterQueue, computeDailyKpis,
  getBayBoardSnapshot, getCustomerVehicleHistory, buildReturnVisitDraft, upsertAppointment,
  detectBayConflict, findNextOpenSlot, transitionAppointmentStatus
} from './scheduler.mjs'
import {
  loadState, saveAppointments, resetState, exportStateJson, importStateJson, MAX_IMPORT_BYTES
} from './storage.mjs'

const $ = id => document.getElementById(id)
const box = (name, ...items) => el('div', {class:name}, items)
const heading = text => el('h2', {}, text)
const small = text => el('small', {}, text)
const bold = text => el('strong', {}, text)
const vehicle = a => [a.vehicleYear, a.vehicleMake, a.vehicleModel].join(' ')
const money = value => '$' + value.toLocaleString('en-US')
const localDay = () => {
  const now = new Date()
  return new Date(now.getTime() - now.getTimezoneOffset()*60000).toISOString().slice(0,10)
}
const labels = {
  scheduled:'Scheduled', 'checked-in':'Checked In', 'in-bay':'In Bay', ready:'Ready',
  completed:'Completed', cancelled:'Cancelled', 'no-show':'No Show'
}
const verbs = {'checked-in':'Check In', 'in-bay':'Move to Bay', ready:'Mark Ready', completed:'Complete'}
const badge = status => el('span', {class:'badge ' + status}, labels[status])
const bays = getBays()
const packages = getServices()
const options = list => list.map(({id,name}) => el('option',{value:id},name))
const statuses = list => options(list.map(id => ({id,name:labels[id]})))
const paths = {
  menu:'M3 5h18M3 12h18M3 19h18', plus:'M12 4v16M4 12h16',
  prev:'M15 5l-7 7 7 7', next:'M9 5l7 7-7 7',
  car:'M3 18v-7l3-6h12l3 6v7zM3 11h18M6 15h2m8 0h2M6 18v2m12-2v2',
  floor:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  catalog:'M3 4h18v5H3zM3 14h18v5H3zM7 6v1m0 9v1',
  data:'M3 6a9 3 0 1 1 18 0 9 3 0 1 1-18 0v12a9 3 0 0 0 18 0V6M3 12a9 3 0 0 0 18 0',
  book:'M12 6Q7 3 2 4v15q5-1 10 2 5-3 10-2V4Q17 3 12 6v15',
  back:'M5 19L19 5M7 5h12v12',
  history:'M3 4v6h6M3 10a9 9 0 1 1 2 8M12 7v6l4 2',
  edit:'M4 16L17 3l4 4L8 20l-5 1zM14 6l4 4'
}
function icon(name) {
  const make = tag => document.createElementNS('http://www.w3.org/2000/svg', tag)
  const svg = make('svg')
  const attrs = {width:18,height:18,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',
    'stroke-width':1.8,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}
  for (const [key,val] of Object.entries(attrs)) svg.setAttribute(key,val)
  const path = make('path')
  path.setAttribute('d',paths[name])
  svg.append(path)
  return svg
}

let store = loadState(localDay())
let date = localDay()
const appointments = () => store.state.appointments
function announce(text) {
  $('live-announcer').textContent = text
}
function notice(text) {
  $('feedback').hidden = !text
  $('feedback').textContent = text
  if (text) announce(text)
}
function selectDay(day) {
  date = day
  $('date').value = day
  $('prev').disabled = day === '0001-01-01'
  $('next').disabled = day === '9999-12-31'
  $('health').hidden = !['recovered','memory-only'].includes(store.health)
  $('health').textContent = store.notice || ''
  notice('')
  renderFloor()
  renderQueue()
}
function show(view) {
  if ($('mobile-nav').open) $('mobile-nav').close()
  for (const button of document.querySelectorAll('[data-view]')) {
    const current = button.dataset.view === view
    $(button.dataset.view).hidden = !current
    if (current) {
      button.setAttribute('aria-current','page')
      document.querySelector('h1').textContent = button.textContent
    } else button.removeAttribute('aria-current')
  }
  document.querySelector('.date-tools').hidden = view !== 'floor'
  notice('')
  $('main').focus()
}
function navigation(parent) {
  const hours = getShopHours()
  const nav = el('nav',{'aria-label':'Workstation'})
  for (const [view,title] of Object.entries({floor:'Live Floor & Queue',catalog:'Bays & Packages',data:'Data & Backup'})) {
    nav.append(el('button',{'data-view':view,onclick:()=>show(view)},[icon(view),title]))
  }
  nav.append(el('a',{href:'./blueprints.html'},[icon('book'),'Blueprints Viewer']),
    el('a',{href:'https://riftspec.com/'},[icon('back'),'Back to riftspec.com']))
  parent.append(box('brand',icon('car'),el('div',{},['QuickBay',small('Auto Service')])),nav,
    box('shop-hours',small('Shop hours'),bold(time(hours.openMin)+' – '+time(hours.closeMin))))
}

function applyChange(result) {
  if (!result.ok) {
    const occupant = result.conflict?.conflicts?.[0]
    if (occupant && result.conflict.reason === 'bay-occupied')
      return vehicle(occupant) + ' is in this bay. Mark it ready first.'
    return result.error || 'Check the appointment details.'
  }
  const saved = saveAppointments(store.state,result.appointments)
  if (saved.ok === false) return saved.error
  store = saved
  return ''
}
function advance(a,target,trigger) {
  const error = applyChange(transitionAppointmentStatus(appointments(),a.id,target,new Date().toISOString()))
  if (error) {
    trigger.closest('.actions').querySelector('.inline-error').textContent = error
    announce(error)
    return
  }
  const area = trigger.closest('#board, table, .queue-cards')
  const selector = area.id ? '#board' : area.matches('table') ? 'table' : '.queue-cards'
  selectDay(date)
  announce(a.customerName + ' · ' + labels[target])
  const focusAction = root => Array.from(root.querySelectorAll('.actions')).find(node=>node.dataset.id === a.id)
  const fallback = document.querySelector(matchMedia('(min-width:768px)').matches ? 'table' : '.queue-cards')
  const group = focusAction(document.querySelector(selector) || $('queue')) || (fallback && focusAction(fallback))
  ;(group?.querySelector('button') || $('search')).focus({preventScroll:true})
}
function actions(a,full) {
  const next = getNextPrimaryStatus(a.status)
  const action = (name,label,handler,content) => el('button',{
    class:name, 'aria-label':label+' for '+a.customerName, title:label,
    onclick:e=>{ e.currentTarget.focus(); handler(e.currentTarget) }
  },content)
  const group = box('actions')
  group.dataset.id = a.id
  if (next) group.append(action('advance',verbs[next],trigger=>advance(a,next,trigger),verbs[next]))
  group.append(action('edit','Edit',()=>booking(a),icon('edit')),
    action('history','View history',()=>historyFor(a),icon('history')))
  if (full && next) {
    const select = el('select',{'aria-label':'Change status for '+a.customerName},[
      el('option',{value:''},'Status…'), ...statuses(ALLOWED_TRANSITIONS[a.status])])
    select.onchange = () => {
      const target = select.value
      select.value = ''
      if (target) advance(a,target,select)
    }
    group.append(select)
  }
  group.append(el('span',{class:'inline-error'}))
  return group
}
function ticket(a,full=false,blocked=false) {
  return el('article',{class:'ticket'},[
    box('section-head', bold(a.customerName), badge(a.status)),
    small([time(a.startMin),vehicle(a),getServiceById(a.serviceId).shortName].join(' · ')),
    full && small([getBayById(a.bayId).name,a.licensePlate,a.customerPhone].filter(Boolean).join(' · ')),
    blocked && small('Bay occupied · mark the current vehicle ready first.'),
    actions(a,full)
  ])
}
function renderFloor() {
  const k = computeDailyKpis(appointments(),date)
  const stat = (label,value) => box('stat',small(label),bold(String(value)))
  $('kpis').replaceChildren(
    stat('Bays Active',k.baysOccupied+' / '+k.totalBays),stat('Waiting / Checked In',k.checkedInCount),
    stat('Ready for Pickup',k.readyCount),stat('Completed Today',k.completedCount),
    stat('Revenue · Projected / Completed',money(k.projectedRevenueUsd)+' / '+money(k.completedRevenueUsd)))
  const slot = k.nextOpenSlot
  $('opening').textContent = slot ? 'Next open · '+time(slot.startMin)+' · '+getBayById(slot.bayId).name : 'No open slots'
  $('board').replaceChildren(...getBayBoardSnapshot(appointments(),date).map(snapshot=>{
    const {bay,activeInBay,waitingQueue,upcomingQueue} = snapshot
    const pickup = filterQueue(appointments(),{date,bayId:bay.id,status:'ready'})
    const line = [activeInBay,...pickup,...waitingQueue,...upcomingQueue].filter(Boolean)
    return el('article',{class:'bay panel'},[
      box('bay-head',box('section-head',el('h3',{},bay.name),
        el('span',{class:'badge '+(activeInBay?'occupied':'available')},[icon('car'),activeInBay?'Occupied':'Available'])),
        el('small',{class:'specialty'},bay.specialty),box('technician',bay.technician)),
      line.length ? line.map(a=>ticket(a,false,!!activeInBay && a.status==='checked-in')) : box('ticket','No active appointments')
    ])
  }))
}
function renderQueue() {
  const rows = filterQueue(appointments(),{date,search:$('search').value,bayId:$('bay').value,
    status:$('status').value,serviceId:$('package').value})
  $('count').textContent = 'Showing '+rows.length+' of '+filterQueue(appointments(),{date}).length+' appointments'
  if (!rows.length) {
    $('queue').replaceChildren(el('p',{},'No matching appointments. Clear filters or choose another day.'))
    return
  }
  const headers = ['Time','Customer','Vehicle','Service','Status','Actions']
  const table = el('table',{'aria-label':'Schedule Queue'},[
    el('thead',{},el('tr',{},headers.map(label=>el('th',{scope:'col'},label)))),
    el('tbody',{},rows.map(a=>el('tr',{},[
      [bold(time(a.startMin)),small(getBayById(a.bayId).name)],
      [bold(a.customerName),small(a.customerPhone)],
      [vehicle(a),small(a.licensePlate)],
      [getServiceById(a.serviceId).shortName,small(money(a.priceUsd))],
      badge(a.status),actions(a,true)
    ].map(content=>el('td',{},content)))))
  ])
  $('queue').replaceChildren(table,box('queue-cards',...rows.map(a=>ticket(a,true))))
}

function historyFor(a) {
  const dialog = $('history')
  const h = getCustomerVehicleHistory(appointments(),a)
  const phone = sanitizeTelHref(h.customerPhone)
  const start = () => {
    dialog.close()
    booking(buildReturnVisitDraft(appointments(),a,localDay()))
  }
  dialog.replaceChildren(
    box('section-head',el('h2',{id:'history-title'},'Customer & Vehicle History'),
      el('button',{onclick:()=>dialog.close()},'Close')),
    el('h3',{},h.customerName),
    phone ? el('a',{href:phone},h.customerPhone) : h.customerPhone,
    box('vehicles',...h.vehicles.map(v=>el('span',{class:'badge'},v))),
    el('p',{},h.visitCount+' visits · '+h.completedCount+' completed · '+money(h.totalSpendUsd)+' spent'),
    el('button',{class:'primary',id:'return',onclick:start},'Book Return Visit'),
    ...h.appointments.map(item=>box('panel',
      box('section-head',bold(item.date+' · '+time(item.startMin)),badge(item.status)),
      small(vehicle(item)+' · '+item.licensePlate),
      getServiceById(item.serviceId).name+' · '+money(item.priceUsd),
      small(item.notes)))
  )
  dialog.showModal()
}
const modal = $('booking')
const form = modal.querySelector('form')
const fields = form.elements
let editing
function populateTimes(preferred) {
  const service = getServiceById(fields.serviceId.value)
  const times = getValidStartTimes(service.durationMin)
  fields.startMin.replaceChildren(...times.map(min=>el('option',{value:min},time(min))))
  fields.startMin.value = times.includes(preferred) ? preferred : times.at(-1)
  const original = appointments().find(a => a.id === editing)
  const price = original?.status === 'completed' && original.serviceId === service.id
    ? original.priceUsd : service.priceUsd
  $('cost').textContent = service.durationMin+' min · '+money(price)
}
function draft() {
  const data = Object.fromEntries(new FormData(form))
  return {...data,id:editing,startMin:Number(data.startMin),vehicleYear:Number(data.vehicleYear)}
}
function checkSlot() {
  const a = draft()
  const conflict = detectBayConflict(appointments(),a)
  const slot = findNextOpenSlot(appointments(),{...a,preferredStartMin:a.startMin})
  const panel = $('conflict')
  panel.hidden = !conflict.hasConflict
  $('save').disabled = conflict.hasConflict
  $('error').textContent = ''
  if (!conflict.hasConflict) return
  const match = conflict.conflicts[0]
  const message = conflict.message + (match ? ' '+match.customerName+' · '+vehicle(match)+' · '+time(match.startMin) : '')
  announce(message)
  panel.replaceChildren(message)
  if (slot) {
    panel.append(el('button',{type:'button',id:'suggest',onclick:()=>{
      fields.bayId.value = slot.bayId
      fields.startMin.value = slot.startMin
      checkSlot()
      fields.startMin.focus()
    }},'Use Next Open Slot · '+getBayById(slot.bayId).name+' · '+time(slot.startMin)))
  } else panel.append(' Choose another day or status.')
}
function countNotes() {
  $('length').textContent = fields.notes.value.length+'/280'
}
function booking(a={}) {
  editing = a.id
  form.reset()
  $('booking-title').textContent = editing ? 'Edit Appointment' : 'New Appointment'
  fields.status.replaceChildren(...statuses(editing ? [a.status,...ALLOWED_TRANSITIONS[a.status]] : ['scheduled','checked-in']))
  fields.date.value = date
  for (const input of fields) {
    if (input.name && a[input.name] != null) input.value = a[input.name]
  }
  populateTimes(a.startMin ?? getShopHours().openMin)
  countNotes()
  modal.showModal()
  checkSlot()
}
fields.notes.oninput = countNotes
for (const name of ['date','bayId','serviceId','startMin','status']) {
  fields[name].onchange = () => {
    if (name === 'serviceId') populateTimes(Number(fields.startMin.value))
    checkSlot()
  }
}
form.onsubmit = event => {
  event.preventDefault()
  checkSlot()
  if ($('save').disabled) return
  const result = upsertAppointment(appointments(),draft(),new Date().toISOString())
  const error = applyChange(result)
  if (error) {
    $('error').textContent = error
    return
  }
  modal.close()
  const focus = document.activeElement
  const origin = focus?.closest('#board, table, .queue-cards')
  const selector = origin?.id ? '#board' : origin?.matches('table') ? 'table' : '.queue-cards'
  if ($('floor').hidden) show('floor')
  selectDay(result.appointment.date)
  const replacement = Array.from(document.querySelectorAll(selector+' .actions'))
    .find(group=>group.dataset.id === result.appointment.id)?.querySelector('.edit')
  if (origin && replacement) replacement.focus()
  else if (focus?.isConnected && focus !== document.body) focus.focus()
  else $('new').focus()
  announce('Appointment saved for '+result.appointment.customerName)
}

function clearFilters() {
  $('search').value = ''
  for (const id of ['bay','status','package']) $(id).value = 'all'
  renderQueue()
  announce($('count').textContent)
}
function replaceSchedule(result,message) {
  store = result
  selectDay(localDay())
  clearFilters()
  notice(message)
}
$('export').onclick = () => {
  const file = new Blob([exportStateJson(store.state)],{type:'application/json'})
  const url = URL.createObjectURL(file)
  el('a',{href:url,download:'quickbay-backup-'+localDay()+'.json'}).click()
  setTimeout(()=>URL.revokeObjectURL(url),1000)
  notice(file.size > MAX_IMPORT_BYTES ? 'Backup downloaded. It exceeds the 64 KB import limit.' : 'Backup downloaded.')
}
$('import').onchange = async event => {
  const input = event.target
  const [file] = input.files
  input.value = ''
  if (!file) return
  if (file.size > MAX_IMPORT_BYTES) return notice('Choose a JSON backup of 64 KB or less.')
  let raw
  try {
    raw = new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer())
  } catch {
    return notice('Could not read this file. Choose a UTF-8 JSON backup.')
  }
  const result = importStateJson(raw)
  if (!result.ok) return notice(result.error+' Choose a valid QuickBay backup.')
  replaceSchedule(result,['Backup imported.',...result.warnings].join(' '))
}
$('reset').onclick = () => $('confirm').showModal()
$('reset-save').onclick = () => {
  $('confirm').close()
  replaceSchedule(resetState(localDay(),{confirmed:true}),'Sample schedule restored.')
}

for (const button of document.querySelectorAll('[data-icon]')) button.prepend(icon(button.dataset.icon))
for (const button of document.querySelectorAll('[data-close]')) button.onclick = () => button.closest('dialog').close()
navigation(document.querySelector('aside'))
navigation($('mobile-nav'))
$('menu').onclick = () => $('mobile-nav').showModal()
$('catalog').replaceChildren(heading(getShopMeta().name),
  el('p',{},formatTime24(getShopHours().openMin)+' – '+formatTime24(getShopHours().closeMin)+' · Local shop hours'),
  ...bays.map(b=>el('article',{class:'panel'},[bold(b.name+' · '+b.specialty),small(b.technician)])),
  heading('Service packages'),
  ...packages.map(s=>el('article',{class:'panel'},[bold(s.name+' · '+s.durationMin+' min · '+money(s.priceUsd)),small(s.description)])))
fields.bayId.replaceChildren(...options(bays))
fields.serviceId.replaceChildren(...options(packages))
$('bay').replaceChildren(el('option',{value:'all'},'All bays'),...options(bays))
$('status').replaceChildren(el('option',{value:'all'},'All statuses'),...statuses(ALL_STATUSES))
$('package').replaceChildren(el('option',{value:'all'},'All packages'),...options(packages))
for (const id of ['search','bay','status','package']) {
  $(id).oninput = () => { renderQueue(); announce($('count').textContent) }
}
$('prev').onclick = () => selectDay(shiftIsoDate(date,-1))
$('next').onclick = () => selectDay(shiftIsoDate(date,1))
$('today').onclick = () => selectDay(localDay())
$('date').onchange = event => {
  const input = event.target
  selectDay(input.value && input.validity.valid ? input.value : date)
}
$('clear').onclick = clearFilters
$('new').onclick = () => { $('new').focus(); booking() }
document.addEventListener('keydown',event=>{
  if (event.altKey || event.ctrlKey || event.metaKey || event.repeat ||
      event.target.matches?.('input,textarea,select,[contenteditable]') || document.querySelector('dialog[open]')) return
  if (event.key.toLowerCase() === 'n') {
    event.preventDefault()
    booking()
  } else if (event.key === '/') {
    event.preventDefault()
    show('floor')
    $('search').focus()
  }
})
show('floor')
selectDay(date)

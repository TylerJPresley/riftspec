export const SHOP_META = Object.freeze({
  name: 'QuickBay Auto Service', tagline: '3-Bay Oil Change & Express Maintenance Admin',
  license: 'MIT', subpath: '/demos/quickbay/'
})
export const SHOP_HOURS = Object.freeze({
  openMin: 480, closeMin: 1050, openLabel: '08:00', closeLabel: '17:30', incrementMin: 15
})
export const BAYS = Object.freeze([
  ['Express Oil', 'Marcus Reid'],
  ['Full Synthetic & Filter', 'Elena Vance'],
  ['Multi-Point & Fluids', 'Devon Brooks']
].map(([specialty, technician], i) => Object.freeze({
  id: 'bay-' + (i+1), number: i+1, name: 'Bay ' + (i+1), specialty, technician
})))
export const SERVICES = Object.freeze([
  ['conventional-oil','Conventional Oil Change','Conventional',25,49,'Standard engine oil and filter service.'],
  ['full-synthetic','Full Synthetic Oil Change','Full Synthetic',30,89,'Full synthetic oil with a fresh filter.'],
  ['high-mileage','High-Mileage Oil Change','High-Mileage',30,74,'Oil formulated for higher mileage engines.'],
  ['diesel-oil','Diesel Oil & Filter','Diesel Oil',45,129,'Diesel engine oil and filter replacement.'],
  ['oil-tire-bundle','Oil + Tire Rotation Bundle','Oil + Tire',45,119,'Oil service and a four-wheel tire rotation.']
].map(([id,name,shortName,durationMin,priceUsd,description]) =>
  Object.freeze({id,name,shortName,durationMin,priceUsd,description})))

export const getShopMeta = () => SHOP_META
export const getShopHours = () => SHOP_HOURS
export const getBays = () => BAYS
export const getServices = () => SERVICES
export const getBayById = id => BAYS.find(b => b.id === id)
export const getServiceById = id => SERVICES.find(s => s.id === id)
export const getValidBayIds = () => BAYS.map(b => b.id)
export const getValidServiceIds = () => SERVICES.map(s => s.id)

export function getValidStartTimes(durationMin = SHOP_HOURS.incrementMin) {
  const result = []
  if (!Number.isFinite(durationMin) || durationMin <= 0) return result
  const {openMin,closeMin,incrementMin} = SHOP_HOURS
  for (let m = openMin; m + durationMin <= closeMin; m += incrementMin) result.push(m)
  return result
}

const pad = n => String(n).padStart(2, '0')
export const formatTime24 = m => pad(Math.floor(m/60)) + ':' + pad(m%60)
export const formatMinutes = m => (Math.floor(m/60)%12 || 12) + ':' + pad(m%60) + (m < 720 ? ' AM' : ' PM')

export function shiftIsoDate(isoDate, deltaDays) {
  const date = new Date(isoDate + 'T00:00:00Z')
  if (!Number.isInteger(deltaDays) || date.toISOString().slice(0,10) !== isoDate) {
    throw new RangeError('Enter a valid date in YYYY-MM-DD format.')
  }
  date.setUTCDate(date.getUTCDate() + deltaDays)
  return date.toISOString().slice(0,10)
}

const drivers = [
  ['Maya Lin',2021,'Honda','Civic','LNX 483'],
  ['Andre Miles',2019,'Ford','F-150','VRT 912'],
  ['Zoe Chen',2018,'Mazda','CX-5','GKM 107'],
  ['Sam Rivera',2023,'Toyota','RAV4','YAT 618'],
  ['Priya Shah',2020,'Subaru','Outback','WBD 446'],
  ['Theo Grant',2016,'Nissan','Altima','TNR 743'],
  ['Rosa Vega',2022,'Kia','Soul','BCK 324'],
  ['Finn Blake',2017,'Ram','2500','DRP 529'],
  ['Avery Bell',2024,'Ford','Escape','RRE 805'],
  ['Nia Adams',2015,'Honda','Accord','CDF 890'],
  ['Jordan Hall',2022,'Hyundai','Elantra','AXZ 336'],
  ['Eli Stone',2020,'Jeep','Wrangler','JXY 254'],
  ['Leah Lewis',2019,'Honda','Fit','TPL 946'],
  ['Miles Reed',2018,'Toyota','Camry','JPR 983']
]

export function createSampleAppointments(todayDate) {
  const rows = []
  function add(driver, bayId, serviceIndex, startMin, status, offset = 0, notes = '') {
    const date = shiftIsoDate(todayDate, offset)
    const [customerName,vehicleYear,vehicleMake,vehicleModel,licensePlate] = drivers[driver]
    const {id: serviceId,durationMin,priceUsd} = SERVICES[serviceIndex]
    const createdAt = date + 'T07:30:00.000Z'
    rows.push({
      id: 'apt-seed-' + pad(rows.length+1), date, bayId, serviceId, startMin, durationMin,
      priceUsd, status, customerName, customerPhone: '(312) 555-01' + pad(driver),
      vehicleYear, vehicleMake, vehicleModel, licensePlate, notes, createdAt, updatedAt: createdAt
    })
  }
  add(8,'bay-1',0,480,'completed')
  add(9,'bay-2',2,480,'completed')
  add(10,'bay-1',1,510,'no-show')
  add(11,'bay-2',4,525,'cancelled')
  add(2,'bay-3',4,525,'ready')
  add(0,'bay-1',0,570,'in-bay',0,'Check tire pressure.')
  add(4,'bay-2',1,570,'in-bay')
  add(5,'bay-3',2,585,'checked-in')
  add(6,'bay-1',1,600,'checked-in')
  add(7,'bay-2',3,615,'scheduled')
  add(3,'bay-3',4,660,'scheduled')
  add(1,'bay-1',0,705,'scheduled')
  add(0,'bay-1',1,600,'completed',-42)
  add(0,'bay-2',0,720,'completed',-110)
  add(4,'bay-2',1,540,'completed',-85)
  add(5,'bay-3',2,810,'completed',-42)
  add(12,'bay-1',0,480,'scheduled',1)
  add(13,'bay-3',4,525,'scheduled',1)
  return rows
}

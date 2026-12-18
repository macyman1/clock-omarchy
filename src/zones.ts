import data from './zones.json'
import { two } from './time'

const displayNames: Record<string, string> = {
  'America/Argentina/Buenos_Aires': 'Buenos Aires', 'Asia/Calcutta': 'Kolkata',
  'Europe/Kiev': 'Kyiv', 'Asia/Katmandu': 'Kathmandu', 'America/St_Johns': 'St. John’s',
  'America/Sao_Paulo': 'São Paulo', 'America/Mexico_City': 'Mexico City',
  'Pacific/Honolulu': 'Honolulu', 'Asia/Dubai': 'Dubai',
}
export const city = (zone: string) => displayNames[zone] || zone.split('/').at(-1)!.replaceAll('_', ' ')
const regions = new Intl.DisplayNames(['en'], { type: 'region' })
export const normalize = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[._’']/g,' ')

const formatters = new Map<string, Intl.DateTimeFormat>()
function formatter(zone: string) {
  let f = formatters.get(zone)
  if (!f) {
    f = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hourCycle:'h23',
      year:'numeric', month:'numeric', day:'numeric', hour:'2-digit', minute:'2-digit' })
    formatters.set(zone,f)
  }
  return f
}

const aliases: Record<string,string> = {
  'Asia/Kolkata': 'India Delhi Mumbai Bombay Ahmedabad Bengaluru Bangalore Chennai Hyderabad Calcutta Pune',
  'Asia/Tokyo': 'Osaka', 'Europe/London':'UK England Edinburgh', 'Asia/Shanghai': 'Beijing',
  'America/New_York':'NYC Eastern EST Boston Washington DC USA', 'America/Chicago':'Central CST Dallas USA',
  'America/Los_Angeles':'San Francisco Pacific PST Seattle USA', 'America/Denver':'Mountain MST USA',
  'Asia/Kathmandu':'Katmandu', 'Australia/Sydney':'Canberra', 'Asia/Dubai':'UAE Abu Dhabi',
  'UTC':'GMT Greenwich', 'Europe/Kyiv':'Kiev',
}

const legacy: Record<string, string> = {
  'Europe/Kyiv': 'Europe/Kiev', 'Asia/Kolkata': 'Asia/Calcutta', 'Asia/Kathmandu': 'Asia/Katmandu',
  'America/Nuuk': 'America/Godthab', 'Pacific/Kanton': 'Pacific/Enderbury',
}
export function usable(zone: string) {
  try { new Intl.DateTimeFormat('en',{timeZone:zone}); return zone }
  catch { return legacy[zone] || '' }
}
export const zones = Object.entries(data).map(([zone, code]) => {
  const name = city(zone)
  const region = code ? regions.of(code)! : 'Coordinated Universal Time'
  return {zone, name, region, find: normalize([name, zone, code, region, aliases[zone] || ''].join(' '))}
}).sort((a,b) => a.name.localeCompare(b.name))

export function formatHour(hour: number, hour24: boolean) {
  return hour24 ? two(hour) : String(hour % 12 || 12)
}
export const meridiem = (hour: number) => hour >= 12 ? 'PM' : 'AM'

function offsetText(delta: number) {
  if (!delta) return 'Same time'
  const hours = Math.floor(Math.abs(delta) / 60)
  const minutes = Math.abs(delta) % 60
  const parts = []
  if (hours) parts.push(hours + (hours === 1 ? 'HR' : 'HRS'))
  if (minutes) parts.push(minutes + 'MIN')
  return (delta < 0 ? '−' : '+') + parts.join(' ')
}

export function worldTime(zone: string, ms: number) {
  const date = new Date(ms)
  const wall = Object.fromEntries(formatter(zone).formatToParts(date)
    .filter(p => p.type !== 'literal').map(p => [p.type, +p.value]))
  const day = Date.UTC(wall.year, wall.month - 1, wall.day)
  const local = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())
  const difference = (day - local) / 60_000 + (wall.hour - date.getHours()) * 60 + wall.minute - date.getMinutes()
  const relative = day === local ? 'Today' : day < local ? 'Yesterday' : 'Tomorrow'
  return {hour:wall.hour, minute:wall.minute, detail:relative + ', ' + offsetText(difference)}
}

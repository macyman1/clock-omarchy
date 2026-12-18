// The public-domain IANA zone.tab retains a representative city for each country.
import { readFileSync, writeFileSync } from 'node:fs'
const rows = readFileSync('/usr/share/zoneinfo/zone.tab','utf8').split('\n')
const zones = Object.fromEntries(rows.filter(row => row && !row.startsWith('#')).map(row => {
  const [country,,name] = row.split('\t')
  return [name, country]
}))
zones.UTC = ''
writeFileSync('src/zones.json', JSON.stringify(zones, null, 2) + '\n')

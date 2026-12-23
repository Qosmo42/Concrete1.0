import { describe, expect, it } from 'vitest'
import { computeLivability, normalizeWeights } from '../src/engine/livability'
import type { POI, NoiseSource } from '../src/services/types'
const poi = (category:string):POI => ({id:category, name:category, category, lat:1,lng:1})
const noise = (distanceM:number):NoiseSource => ({id:'n',name:'Highway',type:'motorway',distanceM,lat:1,lng:1})

it('normalizes weights and defaults to equal weights', () => {
  expect(normalizeWeights({quietSleep:1,walkability:3,cleanAir:0,dining:0})).toEqual({quietSleep:.25,walkability:.75,cleanAir:0,dining:0})
  expect(normalizeWeights({quietSleep:0,walkability:0,cleanAir:0,dining:0}).walkability).toBe(.25)
})
it('scores cited livability and true monthly cost', () => {
  const result = computeLivability({ poi:[poi('grocery'),poi('transit'),poi('park'),...Array.from({length:14},()=>poi('cafe'))], noise:[noise(250)], air:{aqi:20,pm25:8}, weather:{temperatureC:20,windKph:5,uvIndex:2,daylightHours:12}, weights:{quietSleep:10,walkability:10,cleanAir:10,dining:10}, cost:{monthlyRent:45000,commuteAnchor:{label:'Office',minutes:30,costPerTrip:0}} })
  expect(result.score).toBeGreaterThan(60)
  expect(result.components.every(c=>c.citation.length>5)).toBe(true)
  expect(result.trueMonthlyCost).toBe(45000)
})

it('adds 22 round-trip commute fares to rent without pricing time', () => {
  const result = computeLivability({ poi:[], noise:[], air:{aqi:40,pm25:10}, weather:null, weights:{quietSleep:1,walkability:1,cleanAir:1,dining:1}, cost:{monthlyRent:45000,commuteAnchor:{label:'Office',minutes:35,costPerTrip:120}} })
  expect(result.monthlyCommuteCost).toBe(2640)
  expect(result.trueMonthlyCost).toBe(47640)
  expect(result.commuteMinutes).toBe(35)
})
it('uses neutral scores and no fake pros when live feeds are missing', () => {
  const result = computeLivability({ poi:[], noise:[], air:null, weather:null, weights:{quietSleep:10,walkability:10,cleanAir:10,dining:10}, cost:{}, availability:{poi:false,noise:false} })
  expect(result.components.find(c=>c.label==='Quiet sleep')?.score).toBe(50)
  expect(result.components.find(c=>c.label==='Walkability')?.citation).toContain('unavailable')
  expect(result.pros).toHaveLength(0)
  expect(result.trueMonthlyCost).toBeNull()
})

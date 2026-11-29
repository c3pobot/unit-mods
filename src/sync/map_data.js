import log from '../logger.js'
import { eachLimit } from 'async'
import sorter from 'json-array-sorter'
import { dataCache, modCache, playerCache } from '../cache.js'

function mapSetIds(set = {}, array = [], totalCount = 0){
  if(set.setCount > set.count) return
  let count = Math.floor(set.count / set.setCount)
  if(!count || count < 1) return
  for(let i = 0;i<count;i++) array.push({ setId: set.setId })
}
function checkCompleteSets(sets = {}){
  let count = 0
  for(let i in sets){
    if(sets[i].count < sets[i].setCount) continue
    count += (Math.floor(sets[i].count / sets[i].setCount) * sets[i].setCount) || 0
  }
  if(count === 6) return true
}

function mapModSets(mods = [], modSets = {}, modStats = {}, modDef = {}, modEnum = {}){
  let sets = {}, stats = []
  for(let i in mods){
    let def = modDef[mods[i].definitionId], statId = mods[i]?.primaryStat?.stat?.unitStatId || 0
    if(!def) continue
    if(!modEnum[def.setId]) modEnum[def.setId] = { setId: def.setId, nameKey: def.nameKey, setCount: def.setCount }
    if(!sets[def.setId]) sets[def.setId] = { setId: def.setId, count: 0, setCount: +def.setCount }
    if(sets[def.setId]) sets[def.setId].count++
    if(statId) stats.push({ id: `${def.slot}-${statId}`, slot: def.slot, statId: statId })
  }
  let hasCompleteSets = checkCompleteSets(sets)
  if(!hasCompleteSets) return

  let array = []
  for(let i in sets) mapSetIds(sets[i], array)

  array = sorter([{column: 'setId', order: 'ascending'}], array || [])
  if(!array || array?.length === 0) return

  let setStr = array.shift()?.setId
  for(let i in array) setStr += `-${array[i].setId}`
  if(!setStr) return

  if(!modSets[setStr]) modSets[setStr] = { id: setStr, sets: setStr.split('-'),  count: 0 }
  if(modSets[setStr]) modSets[setStr].count++

  for(let i in stats){
    if(!modStats[stats[i].slot]) modStats[stats[i].slot] = { slot: stats[i].slot, stats: {} }
    if(!modStats[stats[i].slot]?.stats[stats[i].statId]) modStats[stats[i].slot].stats[stats[i].statId] = { statId: stats[i].statId, count: 0}
    if(modStats[stats[i].slot]?.stats[stats[i].statId]) modStats[stats[i].slot].stats[stats[i].statId].count++
  }
  return true
}

function mapModType(unit = {}, mods = [], modDef = {}, statDef = {}, modTypeMap = {}){
  try{
    if(!unit.baseId || mods.length == 0) return
    for(let i in mods){
      if(modDef[mods[i].definitionId]?.rarity < 5 || !mods[i]?.primaryStat?.stat?.unitStatId) continue
      let tempDef = modDef[mods[i].definitionId]
      if(!tempDef.slot) continue
      let key = `${tempDef.setId}-${tempDef.slot}-${mods[i].primaryStat.stat.unitStatId}`
      if(!modTypeMap[key]) modTypeMap[key] = { id: key, slot: tempDef.slot, slotNameKey: tempDef.slotNameKey, setId: tempDef.setId, setNameKey: tempDef.nameKey, primaryStat: mods[i].primaryStat.stat.unitStatId, statNameKey: statDef[mods[i].primaryStat.stat.unitStatId]?.nameKey, units: {}, count: 0 }
      if(modTypeMap[key]) modTypeMap[key].count++
      if(!modTypeMap[key].units[unit.baseId]) modTypeMap[key].units[unit.baseId] = { baseId: unit.baseId, nameKey: unit.nameKey, count: 0 }
      if(modTypeMap[key].units[unit.baseId]) modTypeMap[key].units[unit.baseId].count++
    }
  }catch(e){
    log.error(e)
  }
}
function getModSet(unit = {}, modSet = {}, map = {}){
  for(let i in modSet.sets){
    if(!modSet.sets[i]?.setId) continue
    if(!map[modSet.sets[i].setId]) map[modSet.sets[i].setId] = { setId: modSet.sets[i].setId, nameKey: modSet.sets[i].nameKey, setCount: modSet.sets[i].setCount, count: 0, units: {} }
    map[modSet.sets[i].setId].count += modSet.count
    if(!map[modSet.sets[i].setId].units[unit.baseId]) map[modSet.sets[i].setId].units[unit.baseId] = { baseId: unit.baseId, nameKey: unit.nameKey, count: 0 }
    map[modSet.sets[i].setId].units[unit.baseId].count += modSet.count
  }
}
function mapStats(stats = {}, statMap = {}, playerId){
  if(!stats?.final) return
  for(let i in statMap){
    if(!stats.final[i]) continue
    if(i == 2 && stats.final[i] < 1000) console.log(playerId)
    if(stats.final[i] > statMap[i].max) statMap[i].max = stats.final[i]
    if(stats.final[i] < statMap[i].min || statMap[i].min === 0) statMap[i].min = stats.final[i]
    statMap[i].count++
    statMap[i].total += stats.final[i]
  }
}

export default async function(playerIds = []){

  let unitList = await dataCache.all('unitMap', {})
  unitList = Object.values(unitList || {})?.filter(x=>x?.combatType == 1)
  if(!unitList || unitList?.length === 0) return

  let modDef = (await dataCache.get('configMaps', { _id: 'modDefMap' }))?.data
  if(!modDef || !modDef['111']) return

  let statDef = (await dataCache.get('configMaps', { _id: 'statDefMap' }))?.data
  if(!statDef || !statDef[1]) return

  let modTypeMap = {}, modSetMap = {}
  let timeStart = Date.now()
  log.info('started sync of unit-mods')

  await eachLimit(unitList, 5, async(unit)=>{
    if(!unit?.baseId) return

    let players = await playerCache.all('playerModCache', { _id: { $in: playerIds } }, { playerId: 1, allyCode: 1, roster: { [unit.baseId]: { mods: 1, stats: 1 }}})
    players = players?.filter(x=>x.roster && x.roster[unit.baseId]?.mods)
    if(!players || players?.length === 0) return

    let modSets = {}, modStats = {}, modEnum = {}, totalCount = 0
    let statMap = { 1: { nameKey: 'Health', min: 0, max: 0, total: 0, count: 0 }, 5: { nameKey: 'Speed', min: 0, max: 0, total: 0, count: 0 }, 6: { nameKey: 'PD', min: 0, max: 0, total: 0, count: 0 }, 7: { nameKey: 'SD', min: 0, max: 0, total: 0, count: 0 }, 28: { nameKey: 'Prot', min: 0, max: 0, total: 0, count: 0 }}
    for(let i in players){
      mapModType(unit, players[i]?.roster[unit.baseId]?.mods, modDef, statDef, modTypeMap)
      let mapModSetStatus = mapModSets(players[i]?.roster[unit.baseId]?.mods, modSets, modStats, modDef, modEnum)
      if(mapModSetStatus) totalCount++
      mapStats(players[i]?.roster[unit.baseId]?.stats, statMap, players[i].playerId)
    }
    modSets = sorter([{column: 'count', order: 'descending'}], Object.values(modSets) || [])
    if(!modSets || modSets?.length === 0) return
    for(let i in modSets){
      let array = []
      for(let s in modSets[i].sets){
        let def = modEnum[modSets[i].sets[s]]
        if(!def) continue
        array.push({ setId: def.setId, nameKey: def.nameKey, setCount: def.setCount })
      }
      modSets[i].sets = array
      modSets[i].totalCount = totalCount
      modSets[i].pct = (modSets[i].count / totalCount) * 100
    }
    for(let i in modStats){
      modStats[i].stats = sorter([{column: 'count', order: 'descending'}], Object.values(modStats[i].stats) || [])
      if(!modStats[i]?.stats || modStats[i]?.stats?.length === 0) continue
      for(let s in modStats[i].stats){
        modStats[i].stats[s].totalCount = totalCount
        modStats[i].stats[s].pct = (modStats[i].stats[s].count / totalCount) * 100
      }

    }
    await modCache.set('modRecommendation', { _id: unit.baseId }, { sets: modSets, totalCount:  totalCount, stats: modStats, unitStats: statMap, updated: Date.now(), nameKey: unit.nameKey })
    //await modCache.set(unit.baseId, { sets: modSets, totalCount:  totalCount, stats: modStats, unitStats: statMap, updated: Date.now(), nameKey: unit.nameKey })
    for(let i in modSets) getModSet(unit, modSets[i], modSetMap)
  })

  for(let i in modTypeMap) await modCache.set('modTypeRecommendation', { _id: modTypeMap[i].id }, modTypeMap[i])
  for(let i in modSetMap) await modCache.set('modSetRecommendation', { _id: modSetMap[i].setId }, modSetMap[i])

  //for(let i in modTypeMap) await modTypeCache.set(modTypeMap[i].id, modTypeMap[i])
  //for(let i in modSetMap) await modSetCache.set(modSetMap[i].setId, modSetMap[i])
  log.info(`finished sync of unit-mods in ${(( Date.now() - timeStart) / 1000)?.toFixed(2)} seconds`)
  return true
}

import log from './logger.js'
import { MongoCache, MongoCacheShared } from 'mongo-cache'

MongoCacheShared.connect('mongodb://mongo-mods-internal.datastore.svc.cluster.local:27019?replicaSet=rs3&ssl=false&compressors=snappy&retryReads=true&retryWrites=true')

const dataCache = new MongoCache({
  connection_string: 'mongodb://mongo-data-internal.datastore.svc.cluster.local:27017?replicaSet=rs1&ssl=false&compressors=snappy&retryReads=true&retryWrites=true',
  db_name: 'game_data'
 })

 const gaCache = new MongoCache({
    connection_string: 'mongodb://mongo-ga-internal.datastore.svc.cluster.local:27018?replicaSet=rs2&ssl=false&compressors=snappy&retryReads=true&retryWrites=true',
    db_name: 'ga_data'
 })

 const playerCache = new MongoCacheShared.client({
   db_name: 'player_cache'
  })

const modCache = new MongoCacheShared.client({
  db_name: 'mod_data'
 })

function status(){
  let status = modCache.status()
  if(!status) return
  status = gaCache.status()
  if(!status) return
  return playerCache.status()
}
export default { status }
export { dataCache, gaCache, modCache, playerCache }

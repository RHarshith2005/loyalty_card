import {fileURLToPath} from 'node:url'
import {join} from 'node:path'

// Resolve files from this module so the working directory cannot change the database.
export const backendDir=fileURLToPath(new URL('../',import.meta.url))
export const envFile=join(backendDir,'.env')
export const dataDir=join(backendDir,'data')
export const dataPath=(...parts)=>join(dataDir,...parts)
export const publicDir=fileURLToPath(new URL('../../frontend/public/',import.meta.url))
export const viewsDir=fileURLToPath(new URL('../../frontend/views/',import.meta.url))

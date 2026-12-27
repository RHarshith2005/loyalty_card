// The official unmodified SVG ships with the app. No archive extractor is needed.
import {statSync} from 'node:fs'
if(!statSync('frontend/public/google-wallet.svg',{throwIfNoEntry:false})?.size){
  console.error('Restore frontend/public/google-wallet.svg from Git or the English SVG in the official Google Wallet brand kit.')
  process.exitCode=1
}else console.log('Google Wallet button is present.')

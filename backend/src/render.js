import {esc} from '../../frontend/public/js/theme.js'

// Templates receive only escaped text. Replace once so user text is never parsed as markup.
export function render(template,fields){
  return template.replace(/{{(\w+)}}/g,(_,key)=>esc(fields[key]??''))
}

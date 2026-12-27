// import { create } from 'bloodcast'   (or `import * as AsciinemaPlayer from 'bloodcast'` to replace asciinema-player)
// It also defines <blood-cast>. Outside a browser, such as while a page is rendered on a server, it does nothing.
import './web/blood-cast.min.js'

export const BloodCast = globalThis.BloodCast
if (BloodCast) BloodCast.wasmUrl = new URL('./web/bloodcast.wasm', import.meta.url).href
export const create = (...args) => BloodCast.create(...args)
export default BloodCast

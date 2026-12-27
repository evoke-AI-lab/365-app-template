import drawing from '../resources/app-icon.svg' with { type: 'text' }
import logo from './logo.svg' with { type: 'text' }
import reverse from './reverse.svg' with { type: 'text' }
import skin from './room.css' with { type: 'text' }

const source = (svg) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg.trim())
export const light = source(logo)
export const night = source(reverse)
export const icon = source(drawing)
export { skin }

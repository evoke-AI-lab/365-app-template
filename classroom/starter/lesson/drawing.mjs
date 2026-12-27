// Small, deterministic SVG drawings. Only numerical geometry and authored colours go into markup.
export const group = (x,y,shape,scale=1) => `<g transform="translate(${x} ${y}) scale(${scale})">${shape}</g>`
export const patch = (n,fill) => `<path d="${n}" fill="${fill}"/>`
export function sprout(size=1,flower=false){
  return group(0,0,`<ellipse cx="0" cy="0" rx="10" ry="3.8" fill="#462a23" opacity=".27"/>
    <path d="M0 0Q-3 -13 2 -21" stroke="#16503b" fill="none" stroke-width="2.6"/>
    ${patch('M0 -5Q-14 -2 -15 -15Q-2 -17 0 -5','#187451')}
    ${patch('M0 -5L-15 -15Q-2 -17 0 -5','#91ce55')}
    ${patch('M-1 -10Q12 -6 14 -22Q-1 -23 -1 -10','#147b59')}
    ${patch('M-1 -10L14 -22Q-1 -23 -1 -10','#bddd50')}
    ${flower?flowerHead(2,-22):''}`,size)
}
function flowerHead(x,y) {
  return group(x,y,Array.from({length:6},(_,i)=>`<ellipse cy="-6" ry="6.5" rx="3.8" transform="rotate(${60*i})" fill="${i%2?'#f99431':'#ffbc3d'}"/>`).join('')+'<circle r="5" fill="#733b24"/>')
}
export function tile(x,y,top='#c6854d',side='#a25a32',edge='#d79863'){
 return group(x,y,patch('M-22 0L0 11L22 0V8L0 20L-22 8Z',side)+patch('M0 11L22 0V8L0 20Z',edge)+patch('M-22 0L0 -11L22 0L0 11Z',top))
}
export function sky(body,caption,cls=''){
  return `<svg viewBox="0 0 600 422" class="land ${cls}" role="img" aria-label="${caption}" xmlns="http://www.w3.org/2000/svg">
  <defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="#93d9ef"/><stop offset=".75" stop-color="#fff6c8"/></linearGradient>
  <linearGradient id="lawn" x2=".1" y2="1"><stop stop-color="#b3d88a"/><stop offset="1" stop-color="#eff4bc"/></linearGradient></defs>
  <path d="M0 0H600V422H0Z" fill="url(#sky)"/><circle cx="500" cy="72" r="34" fill="#ffdf78"/>
  <g fill="#fff" opacity=".78"><path d="M44 79q6 -18 25 -18q22 -39 55 -1q20 -6 32 19Z"/><path d="M342 99q11 -18 26 -12q24 -30 45 1q12 -3 22 11Z"/></g>
  <path fill="#80b8ab" d="M0 163L84 118L132 142L214 88L269 136L304 116L396 164L552 111L600 142V243H0Z"/>
  <path fill="#418c76" d="M0 132L63 145L128 137L196 169L286 138L324 158L436 126L469 135L557 115L600 131V222H0Z"/>
  <path fill="url(#lawn)" d="M0 166Q225 126 600 169V422H0Z"/>
  <path fill="#8bbd6a" opacity=".44" d="M0 223L244 158L201 161L0 182ZM600 256L326 154L381 155L600 195ZM0 316L146 422H0ZM600 316L451 422H600Z"/>
  ${body}</svg>`
}

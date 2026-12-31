const paths={
  grid:'M3 3.2h6.6v6.6H3zM14.4 3.2H21v6.6h-6.6zM3 14.2h6.6v6.6H3zM14.4 14.2H21v6.6h-6.6z',
  variants:'M3 3.6h18v2.6H3zM10.2 6.6V10H6v2h12v-2h-4.2V6.6M3 20.4h18M5 17.1l1.5-2.4m4 2.4 1.5-2.4m4 2.4 1.5-2.4',
  headphones:'M3 14v-2.8a9 9 0 0 1 18 0V14M5 12H7v8H5c-1.52 0-2.5-1.02-2.5-2.5v-3C2.5 13 3.5 12 5 12Zm14 0H17v8h2c1.52 0 2.5-1.02 2.5-2.5v-3C21.5 13 20.5 12 19 12Z',
  play:'M7 4.7 19 12 7 19.3Z',
  check:'M4 12.3 9.55 18 20 6.6',
  sound:'M2.5 9h4.3l5.3-4.6v15.2L6.8 15H2.5zM15.86 8.9q3.1 3.1 0 6.2M18.8 6.1q5.9 5.9 0 11.8',
  mute:'M2.5 9h4.3l5.3-4.6v15.2L6.8 15H2.5zM16.5 9.6l5 5m0-5-5 5',
  gear:'M10 2.4h4l.7 2.18 2.39 1.37 2.18-.56 1.99 3.45-1.56 1.72v2.86l1.56 1.72-1.99 3.45-2.18-.56-2.39 1.37-.7 2.2h-4l-.7-2.2-2.39-1.37-2.18.56-1.99-3.45 1.56-1.72v-2.86L2.74 8.84l1.99-3.45 2.18.56L9.3 4.58zM15.25 12a3.25 3.25 0 1 1-6.5 0 3.25 3.25 0 1 1 6.5 0',
  home:'M8 3H5Q3 3 3 5V8M21 8V5Q21 3 19 3H16M3 16V19Q3 21 5 21H8M16 21H19Q21 21 21 19V16M16.5 12a4.5 4.5 0 1 1-9 0 4.5 4.5 0 1 1 9 0',
  tap:'M8.1 13V7a1.55 1.55 0 0 1 3.1 0v4.4-1.1a1.5 1.5 0 0 1 3 0v1.4-.87a1.45 1.45 0 0 1 2.9 0v1.28-.47a1.42 1.42 0 0 1 2.84 0V15c0 2.48-1.64 4.08-1.64 6.05H9.52c-.27-1.27-1.56-2.64-2.35-3.53l-3.4-3.78c-1.07-1.16.18-3.02 1.67-2.33L8.1 13ZM4.5 8q-.7-5.9 5-6.05Q14 1.9 14.7 6.3',
  star:'M12 2.4l2.95 6.18 6.85 1.02-4.89 4.89 1.12 6.91L12 18.07 5.97 21.4l1.12-6.91L2.2 9.6l6.85-1.02z',
  bolt:'M14.1 1.9 4.67 13h5.86L9.3 22.1 19.33 10.4h-6.54z',
  press:'M3 3h18M8.5 3v4H6v3h12V7h-2.5V3M3 21h18M8 13l4 4 4-4',
  pause:'M6 5h4v14H6zM14 5h4v14h-4z',
  up:'M5 10 12 3l7 7M12 3v13M4 21h16',
  right:'M8 4.5 15.5 12 8 19.5',left:'M16 4.5 8.5 12l7.5 7.5',next:'M3 12h17M13 5l7 7-7 7',
  again:'M3 9a9.2 9.2 0 1 1 .6 8M3 3v6h6',
  orbit:'M5 8C14 5 22 8 22 12S9 19 4 15L2 13m0 4v-4h4M10 4C6 7 6 20 12 21S19 7 14 3',
  zoom:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6m-14-11h6m-3-3v6',
  top:'M16 14a4 4 0 1 1-8 0 4 4 0 1 1 8 0M21 14a9 8 0 1 1-18 0 9 8 0 1 1 18 0M12 2v4m-2-4h4',
  full:'M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6',
  frame:'M3 4h5M3 4v5m13-5h5v5M3 15v5h5m8 0h5v-5M7 12h10',
  close:'M6 6l12 12M6 18 18 6',
  help:'M21.6 12a9.6 9.6 0 1 1-19.2 0 9.6 9.6 0 1 1 19.2 0M9.2 9a2.9 2.9 0 1 1 4.4 2.65c-1 .61-1.6 1.05-1.6 2.51M12 17.4v-.22'
}
export function icon(node,name){
  if(node.dataset.i===name&&node.firstChild)return
  node.dataset.i=name
  const weight=name==='tap'?1.54:name==='next'||name==='right'?2.6:1.95
  const fill=['star','bolt','pause','play'].includes(name)?'currentColor':'none'
  node.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true" stroke-linecap="round" stroke-linejoin="round" stroke="currentColor" fill="'+fill+'" stroke-width="'+weight+'"><path d="'+paths[name]+'"/></svg>'
}
export function initializeIcons(){
  for(const node of document.querySelectorAll('[data-i]'))icon(node,node.dataset.i)
}
export function glyph(name){
  const node=document.createElement('i')
  icon(node,name)
  return node
}

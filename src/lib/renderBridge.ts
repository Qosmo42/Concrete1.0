/** Lets the screenshot button render through the bloom composer when it is active. */
let renderFn: (() => void) | null = null
export const setCaptureRender = (fn: (() => void) | null) => { renderFn = fn }
export const getCaptureRender = () => renderFn

// 在这台电脑上选文件夹、打开文件夹。网页拿不到完整路径，所以由后台弹系统自带的窗口
import { extname, join } from 'node:path'
import { runProcess } from './proc.js'
import { BadRequest } from './store.js'

const onMac = () => { if (process.platform !== 'darwin') throw new BadRequest('这台电脑不支持弹窗选择，请直接填写完整路径') }

let open = false
export async function pickFolder({ start, english, signal }) {
  onMac()
  if (open) throw new BadRequest('选择文件夹的窗口已经打开了，看看是不是被别的窗口挡住了')
  open = true
  try {
    let path = ''
    const words = english ? 'Choose a project folder, or create a new one' : '选一个项目文件夹，也可以在这里新建'
    const proc = await runProcess({
      bin: 'osascript', args: ['-l', 'JavaScript', join(import.meta.dirname, 'folder.jxa.js'), words, ...(start ? [start] : [])],
      signal, onLine: line => { path = line },
    })
    if (proc.code && !proc.aborted && !proc.timedOut) throw new BadRequest('没能打开选择窗口，请直接填写完整路径')
    return path.length > 1 ? path.replace(/\/$/, '') : path
  } finally { open = false }
}

export async function showFolder(path) {
  onMac()
  // 名字像程序的文件夹（比如 x.app）只定位，不打开，免得把它运行起来
  const proc = await runProcess({ bin: 'open', args: extname(path) ? ['-R', path] : ['-a', 'Finder', path], timeoutMs: 10_000 })
  if (proc.code !== 0) throw new BadRequest('打不开这个文件夹，可能已经被移动或删除')
}

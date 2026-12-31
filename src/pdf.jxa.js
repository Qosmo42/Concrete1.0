// 用 macOS 自带的 PDFKit 读 PDF：osascript -l JavaScript pdf.jxa.js <文件> [图片放哪个文件夹]
// 给了文件夹就把前 10 页画成图片，用于没有文字的扫描件
ObjC.import('PDFKit')
ObjC.import('AppKit')
function run([file, dir]) {
  const doc = $.PDFDocument.alloc.initWithURL($.NSURL.fileURLWithPath(file))
  if (doc.isNil()) return JSON.stringify({ error: '打不开，文件可能坏了' })
  if (doc.isLocked) return JSON.stringify({ error: '有密码，打不开' })
  const count = Number(doc.pageCount), pages = [], images = []
  if (!dir) for (let i = 0; i < count; i++) pages.push(ObjC.unwrap(doc.pageAtIndex(i).string) || '')
  else for (let i = 0; i < Math.min(count, 10); i++) {
    const page = doc.pageAtIndex(i), { size } = page.boundsForBox(0), k = 1600 / Math.max(size.width, size.height)
    const rep = $.NSBitmapImageRep.imageRepWithData(page.thumbnailOfSizeForBox($.NSMakeSize(size.width * k, size.height * k), 0).TIFFRepresentation)
    images.push(`page-${i + 1}.png`)
    rep.representationUsingTypeProperties($.NSBitmapImageFileTypePNG, $()).writeToFileAtomically(`${dir}/${images.at(-1)}`, true)
  }
  return JSON.stringify({ count, pages, images })
}

export async function validateScreenshots(files) {
    if (files.length > 3) throw new Error('Maksimal 3 screenshot per submission.');
    for (const [index, file] of files.entries()) {
        const prefix = `Screenshot ${index + 1}: `;
        if (!file.size || file.size > 5 * 1024 * 1024) throw new Error(`${prefix}ukuran file harus lebih dari 0 dan maksimal 5 MB.`);
        const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
        const text = (start, end) => String.fromCharCode(...bytes.slice(start, end));
        const mime = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff ? 'image/jpeg'
            : bytes.slice(0, 8).join(',') === '137,80,78,71,13,10,26,10' ? 'image/png'
                : text(0, 4) === 'RIFF' && text(8, 12) === 'WEBP' ? 'image/webp' : null;
        if (!mime || file.type && file.type !== mime) throw new Error(`${prefix}pilih gambar JPG, JPEG, PNG, atau WebP yang valid.`);
    }
}

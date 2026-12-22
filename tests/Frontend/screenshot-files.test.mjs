import test from 'node:test';
import assert from 'node:assert/strict';
import { validateScreenshots } from '../../resources/js/components/screenshot-files.js';

test('screenshots validate content signatures, MIME, size and count before uploading', async () => {
    const png = new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], { type: 'image/png' });
    const jpeg = new Blob([new Uint8Array([255, 216, 255, 224])], { type: 'image/jpeg' });
    const webp = new Blob(['RIFF0000WEBP'], { type: 'image/webp' });
    await validateScreenshots([png, jpeg, webp]);
    await validateScreenshots([]);
    await assert.rejects(validateScreenshots([png, png, png, png]), /Maksimal 3/);
    await assert.rejects(validateScreenshots([new Blob([new Uint8Array(5 * 1024 * 1024 + 1)])]), /5 MB/);
    await assert.rejects(validateScreenshots([new Blob([], { type: 'image/png' })]), /lebih dari 0/);
    await assert.rejects(validateScreenshots([new Blob(['not an image'], { type: 'image/png' })]), /gambar/);
    await assert.rejects(validateScreenshots([new Blob([await png.arrayBuffer()], { type: 'image/jpeg' })]), /gambar/);
});

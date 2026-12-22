import fs from 'node:fs/promises';
import path from 'node:path';

const filePath = path.join(process.cwd(), 'data', 'courses.json');

export async function loadCourses() {
    try {
        const text = await fs.readFile(filePath, 'utf-8');
        const items = JSON.parse(text);
        return Array.isArray(items) ? items : [];
    } catch (err) {
        if (err.code === 'ENOENT') {
            await fs.mkdir(path.dirname(filePath), { recursive: true });
            await fs.writeFile(filePath, '[]\n', 'utf-8');
            return [];
        }
        throw err;
    }
}

export async function saveCourses(items) {
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, JSON.stringify(items, null, 2) + '\n', 'utf-8');
}
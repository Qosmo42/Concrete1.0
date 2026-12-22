import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

function check(directory) {
    for (const file of readdirSync(directory, { withFileTypes: true })) {
        const path = join(directory, file.name);
        if (file.isDirectory()) check(path);
        else if (file.name.endsWith('.js')) {
            const result = spawnSync(process.execPath, ['--check', path], { stdio: 'inherit', windowsHide: true });
            if (result.error) throw result.error;
            if (result.status !== 0) process.exit(result.status ?? 1);
        }
    }
}
check('resources/js');
console.log('Frontend JavaScript syntax: PASS');

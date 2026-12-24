
import { createClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';
import path from 'path';

// Load .env file
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const supabaseUrl = process.env.VITE_SUPABASE_URL;
const supabaseKey = process.env.VITE_SUPABASE_ANON_KEY;

console.log('--- Supabase Connection Test ---');
console.log('URL:', supabaseUrl);
console.log('Key Length:', supabaseKey ? supabaseKey.length : 'MISSING');

if (!supabaseUrl || !supabaseKey) {
    console.error('ERROR: Missing credentials in .env');
    process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey);

async function testConnection() {
    try {
        // Try to fetch something public or check health
        // fetching healthhub-crm tables might fail if RLS blocks anon, 
        // but connection failure usually throws earlier or on request
        const { data, error } = await supabase.from('profiles').select('count', { count: 'exact', head: true });

        if (error) {
            console.error('CONNECTION FAILED:', error.message);
            if (error.code) console.error('Error Code:', error.code);
        } else {
            console.log('CONNECTION SUCCESSFUL!');
            console.log('Supabase is reachable and keys are valid.');
        }
    } catch (err) {
        console.error('UNEXPECTED ERROR:', err);
    }
}

testConnection();

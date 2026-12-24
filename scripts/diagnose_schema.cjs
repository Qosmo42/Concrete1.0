
const { createClient } = require('@supabase/supabase-js');
require('dotenv').config({ path: 'f:/healthhub-crm/.env' });

const supabaseUrl = process.env.VITE_SUPABASE_URL;
const anonKey = process.env.VITE_SUPABASE_ANON_KEY || process.env.ANON_KEY;

if (!supabaseUrl || !anonKey) {
  console.error("Missing URL or Key in .env");
  process.exit(1);
}

console.log("Using URL:", supabaseUrl);

const supabase = createClient(supabaseUrl, anonKey);

async function diagnose() {
  console.log("--- Supabase Diagnostic (ANON) ---");
  
  try {
    // 1. Check Hospitals Schema
    const { data: hospData, error: hospErr } = await supabase.from('hospitals').select('*').limit(1);
    if (hospErr) {
      console.error("Hospitals Error:", hospErr);
    } else if (hospData && hospData.length > 0) {
      console.log("Hospitals Columns:", Object.keys(hospData[0]));
    } else {
      console.log("Hospitals table empty or inaccessible.");
    }

    // 2. Check Doctors Schema
    const { data: docData, error: docErr } = await supabase.from('doctors').select('*').limit(1);
    if (docErr) {
      console.error("Doctors Error:", docErr);
    } else if (docData && docData.length > 0) {
      console.log("Doctors Columns:", Object.keys(docData[0]));
    } else {
      console.log("Doctors table empty or inaccessible.");
    }
  } catch (err) {
    console.error("Critical Execution Error:", err);
  }
}

diagnose();


import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';

dotenv.config({ path: 'f:/healthhub-crm/.env' });

const supabase = createClient(
  process.env.VITE_SUPABASE_URL,
  process.env.SERVICE_ROLE_KEY // Use service role to bypass RLS for diagnostics
);

async function diagnose() {
  console.log("--- Supabase Diagnostic ---");
  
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

  // 3. Check RLS policies (via information_schema if possible)
  const { data: policies, error: polErr } = await supabase.rpc('get_policies', { table_name: 'doctors' });
  // Note: get_policies is likely not an RPC, so we usually can't check this easily without SQL editor.
}

diagnose();

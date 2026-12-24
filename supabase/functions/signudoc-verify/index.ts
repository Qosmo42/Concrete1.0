// signudoc-verify: public document verification by verification code.
// Returns only non-sensitive facts (title, status, hashes, signer names and times,
// audit-chain validity). It never returns emails, IPs, tokens or file contents.
// The page also lets a visitor hash a PDF in their browser and compare it to final_sha256.

import { handle, HttpError, json, serviceClient } from '../_shared/signudoc-server.ts';

Deno.serve(
  handle(async (req) => {
    const body = await req.json().catch(() => ({}));
    const code = String(body.code ?? '').trim().toUpperCase();
    if (!/^[A-F0-9]{12}$/.test(code)) throw new HttpError(400, 'Enter the 12-character verification code.');
    const sb = serviceClient();
    const { data: doc, error } = await sb
      .from('signudoc_documents')
      .select('id,title,doc_type,status,original_sha256,final_sha256,sent_at,completed_at,verification_code')
      .eq('verification_code', code)
      .maybeSingle();
    if (error) throw new HttpError(500, error.message);
    if (!doc || doc.status === 'draft') return json({ found: false });

    const { data: signers } = await sb
      .from('signudoc_signers')
      .select('name,role_label,status,signed_at,kind')
      .eq('document_id', doc.id)
      .eq('kind', 'signer')
      .order('sign_order');
    const { data: chain } = await sb.rpc('signudoc_verify_chain', { _doc: doc.id });
    const row = Array.isArray(chain) ? chain[0] : chain;

    return json({
      found: true,
      title: doc.title,
      docType: doc.doc_type,
      status: doc.status,
      sentAt: doc.sent_at,
      completedAt: doc.completed_at,
      originalSha256: doc.original_sha256,
      finalSha256: doc.final_sha256,
      signers: (signers ?? []).map((s) => ({ name: s.name, roleLabel: s.role_label, status: s.status, signedAt: s.signed_at })),
      auditChain: { valid: !!row?.valid, events: row?.events ?? 0 },
    });
  }),
);

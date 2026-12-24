// Sends a saved MOU into SignuDoc as a draft (nothing is emailed here).
import { supabase } from '../integrations/supabase/client';
import { updateAgreement } from '../services/supabase';
import {
  createDraft, deleteDraft, loadBundle, newId, saveSignersAndFields, updateDraft, uploadOriginalPdf,
  type DraftDetails, type DraftField, type DraftSigner,
} from '../services/signudoc';

export const OPEN_DRAFT_KEY = 'signudoc-open-document';

/** A signature/date box, as fractions of an A4 page (top-left origin). */
export interface SignMarker {
  party: 'company' | 'partner';
  type: 'signature' | 'date';
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

interface Args {
  agreementId: string;
  partnerName: string;
  pdf: Blob;
  pageCount: number;
  markers: SignMarker[];
  company: { name: string; email: string; title: string };
  partner: { name: string; email: string; title: string };
}

/** Creates (or refreshes) the SignuDoc draft for an MOU and remembers it for the SignuDoc screen. */
export const sendAgreementToSignDoc = async (a: Args): Promise<{ linked: boolean }> => {
  const { data: auth } = await supabase.auth.getUser();
  const userId = auth.user?.id;
  if (!userId) throw new Error('You are signed out. Please sign in again.');

  const { data: row } = await supabase.from('agreements').select('*').eq('id', a.agreementId).maybeSingle();
  const linkedId: string | null = (row as any)?.signudoc_document_id ?? null;
  let existingId: string | null = null;
  if (linkedId) {
    const { document } = await loadBundle(linkedId);
    if (document.status === 'draft') existingId = linkedId;
  }
  const docId = existingId ?? newId();

  const details: DraftDetails = {
    title: `MOU - ${a.partnerName}`,
    doc_type: 'mou',
    description: null,
    message: null,
    source: 'upload',
    content_text: null,
    signing_mode: 'sequential',
    expires_at: null,
    original_path: await uploadOriginalPdf(userId, a.pdf),
    page_count: a.pageCount,
    reference_type: 'agreement',
    reference_id: a.agreementId,
  };
  if (existingId) await updateDraft(docId, details);
  else await createDraft(docId, userId, details);

  const signers: DraftSigner[] = [a.company, a.partner].map((s, i) => ({
    id: newId(),
    name: s.name.trim(),
    email: s.email.trim().toLowerCase(),
    role_label: s.title.trim() || null,
    kind: 'signer',
    sign_order: i + 1,
  }));
  const fields: DraftField[] = a.markers.map((m) => ({
    id: newId(),
    signer_id: signers[m.party === 'company' ? 0 : 1].id,
    field_type: m.type,
    page: m.page,
    x: m.x,
    y: m.y,
    width: m.width,
    height: m.height,
    required: true,
    label: null,
  }));

  try {
    await saveSignersAndFields(docId, signers, fields);
  } catch (e) {
    if (!existingId) await deleteDraft(docId);
    throw e;
  }

  // Needs the 20261222 migration; without it the draft still works, only status sync is off.
  const { error } = await updateAgreement(a.agreementId, { signudoc_document_id: docId } as any);
  window.sessionStorage.setItem(OPEN_DRAFT_KEY, docId);
  return { linked: !error };
};
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Printer, X } from 'lucide-react';
import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas';
import { toast } from 'sonner';
import { supabase } from '../../integrations/supabase/client';

export interface InvoiceRecord { id: string; invoice_number: string; issue_date: string; due_date: string | null; currency: string; subtotal: number; discount_amount?: number; tax_amount: number; total_amount: number; amount_paid: number; balance_due: number; billing_name: string; billing_email: string | null; billing_phone: string | null; billing_address?: string | null; customer_gstin?: string | null; case_id?: string | null; patient_id?: string | null; payment_method?: string | null; transaction_reference?: string | null; payment_date?: string | null; }
interface InvoicePreviewProps { invoice: InvoiceRecord; items: Array<{ id: string; description: string; quantity: number; unit_price: number; line_total: number; sac_code?: string | null; gst_rate?: number | null }>; templateHtml?: string; onClose: () => void; }

const symbols: Record<string, string> = { INR: '₹', USD: '$', EUR: '€', GBP: '£', AED: 'AED' };
const money = (amount: number, currency: string) => `${symbols[currency] || currency} ${Number(amount || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const escapeHtml = (value: unknown) => String(value ?? '').replace(/[&<>'"]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#039;', '"': '&quot;' }[character] || character));
const placeholder = (value: unknown) => value === null || value === undefined || value === '' ? '—' : String(value);

const InvoicePreview: React.FC<InvoicePreviewProps> = ({ invoice, items, templateHtml, onClose }) => {
  const fallbackRef = useRef<HTMLDivElement>(null);
  const templateRef = useRef<HTMLIFrameElement>(null);
  const [downloading, setDownloading] = useState(false);
  const [settings, setSettings] = useState<any>({});
  useEffect(() => {
    supabase.from('billing_settings').select('*').eq('id', true).maybeSingle()
      .then(({ data }) => { if (data) setSettings(data); });
  }, []);
  const renderedTemplate = useMemo(() => {
    if (!templateHtml) return '';
    const itemRows = items.map((item) => `<tr style="border-bottom:1px solid #e2e8f0"><td style="padding:12px">${escapeHtml(item.description)}</td><td style="padding:12px;text-align:center">${escapeHtml(item.quantity)}</td><td style="padding:12px;text-align:right">${money(item.unit_price, invoice.currency)}</td><td style="padding:12px;text-align:right;font-weight:700">${money(item.line_total, invoice.currency)}</td></tr>`).join('');
    const invoiceDetails = `<div style="margin:20px 0;padding:14px 16px;background:#f8fafc;border-left:4px solid #0d9488;font-family:Arial,sans-serif;font-size:13px;color:#334155"><strong style="font-size:16px;color:#0f172a">INVOICE ${escapeHtml(invoice.invoice_number)}</strong><br>Issued: ${new Date(invoice.issue_date).toLocaleDateString()}${invoice.due_date ? ` &nbsp;|&nbsp; Due: ${new Date(invoice.due_date).toLocaleDateString()}` : ''}<br>Balance due: <strong>${money(invoice.balance_due, invoice.currency)}</strong></div>`;
    const firstItem = items[0];
    const tokens: Record<string, unknown> = {
      COMPANY_CIN: settings.company_cin, COMPANY_GSTIN: settings.company_gstin,
      INVOICE_NUMBER: invoice.invoice_number, INVOICE_DATE: new Date(invoice.issue_date).toLocaleDateString(), DUE_DATE: invoice.due_date ? new Date(invoice.due_date).toLocaleDateString() : '',
      CUSTOMER_NAME: invoice.billing_name, CUSTOMER_ADDRESS: invoice.billing_address, CUSTOMER_COUNTRY: invoice.billing_address, CUSTOMER_PHONE: invoice.billing_phone, CUSTOMER_EMAIL: invoice.billing_email, CUSTOMER_GSTIN: invoice.customer_gstin,
      CASE_ID: invoice.case_id, PATIENT_ID: invoice.patient_id,
      ITEM_1_NAME: firstItem?.description, ITEM_1_DESCRIPTION: firstItem?.description, ITEM_1_SAC: firstItem?.sac_code, ITEM_1_QTY: firstItem?.quantity, ITEM_1_RATE: firstItem ? money(firstItem.unit_price, invoice.currency) : '', ITEM_1_TAXABLE: firstItem ? money(firstItem.line_total, invoice.currency) : '', ITEM_1_GST: firstItem?.gst_rate ? `${firstItem.gst_rate}%` : '0%', ITEM_1_TOTAL: firstItem ? money(firstItem.line_total, invoice.currency) : '',
      SUBTOTAL: money(invoice.subtotal, invoice.currency), DISCOUNT: money(invoice.discount_amount || 0, invoice.currency), TAXABLE_VALUE: money(invoice.subtotal, invoice.currency), CGST: money(0, invoice.currency), SGST: money(0, invoice.currency), IGST: money(invoice.tax_amount, invoice.currency), GRAND_TOTAL: money(invoice.total_amount, invoice.currency),
      AMOUNT_PAID: money(invoice.amount_paid, invoice.currency), BALANCE_DUE: money(invoice.balance_due, invoice.currency),
      PAYMENT_METHOD: invoice.payment_method, TRANSACTION_REFERENCE: invoice.transaction_reference, PAYMENT_DATE: invoice.payment_date,
      BANK_NAME: settings.bank_name, BANK_ACCOUNT: settings.bank_account, BANK_IFSC: settings.bank_ifsc, UPI_ID: settings.upi_id,
    };
    const withTokens = Object.entries(tokens).reduce((html, [token, value]) => html.split(`{{${token}}}`).join(escapeHtml(placeholder(value))), `${invoiceDetails}${templateHtml}`);
    return withTokens
      .replace(/\bquotation\b/gi, 'Invoice')
      .replace(/{{patient_name}}/g, escapeHtml(invoice.billing_name))
      .replace(/{{patient_email}}/g, escapeHtml(invoice.billing_email || ''))
      .replace(/{{date}}/g, new Date(invoice.issue_date).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }))
      .replace(/{{invoice_number}}/g, escapeHtml(invoice.invoice_number))
      .replace(/{{invoice_due_date}}/g, invoice.due_date ? new Date(invoice.due_date).toLocaleDateString() : '')
      .replace(/{{items}}/g, itemRows)
      .replace(/{{currency}}/g, symbols[invoice.currency] || invoice.currency)
      .replace(/{{total_amount}}/g, Number(invoice.total_amount).toLocaleString());
  }, [invoice, items, settings, templateHtml]);

  const print = () => {
    if (templateHtml && templateRef.current?.contentWindow) { templateRef.current.contentWindow.print(); return; }
    window.print();
  };
  const downloadPdf = async () => {
    const target = templateHtml ? templateRef.current?.contentDocument?.body : fallbackRef.current;
    if (!target) return;
    setDownloading(true);
    try {
      const canvas = await html2canvas(target, { scale: 2, backgroundColor: '#ffffff', useCORS: true });
      const pdf = new jsPDF('p', 'mm', 'a4'); const width = 210; const height = (canvas.height * width) / canvas.width;
      pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, width, height); pdf.save(`${invoice.invoice_number}.pdf`);
    } catch (error) { console.error('Invoice PDF generation failed:', error); toast.error('Unable to generate the invoice PDF.'); }
    finally { setDownloading(false); }
  };
  return <div className="fixed inset-0 z-[100] bg-slate-950/70 backdrop-blur-sm p-4 sm:p-8 flex items-center justify-center" onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}><div className="w-full max-w-5xl h-full max-h-[95vh] bg-slate-100 rounded-2xl overflow-hidden shadow-2xl flex flex-col"><div className="p-4 bg-white border-b flex items-center justify-between"><div><p className="font-black text-slate-800">Invoice preview</p><p className="text-xs text-slate-500">{templateHtml ? 'Using the selected quotation template' : 'No template selected — using the standard invoice layout'}</p></div><div className="flex gap-2"><button onClick={print} className="px-3 py-2 text-sm font-bold text-slate-600 hover:bg-slate-100 rounded-lg"><Printer size={16} className="inline mr-2" />Print</button><button onClick={downloadPdf} disabled={downloading} className="px-3 py-2 text-sm font-bold text-white bg-teal-600 hover:bg-teal-700 rounded-lg disabled:opacity-50"><Download size={16} className="inline mr-2" />{downloading ? 'Preparing…' : 'Download PDF'}</button><button onClick={onClose} className="p-2 text-slate-500 hover:bg-slate-100 rounded-lg" aria-label="Close invoice"><X size={20} /></button></div></div><div className="flex-1 overflow-auto p-4 sm:p-8">{templateHtml ? <iframe ref={templateRef} title="Invoice document" srcDoc={renderedTemplate} className="block mx-auto w-[794px] max-w-full min-h-[1123px] bg-white shadow" /> : <div ref={fallbackRef} className="mx-auto max-w-[794px] min-h-[1000px] bg-white shadow p-8 sm:p-14 text-slate-700"><div className="flex justify-between border-b-2 border-teal-600 pb-7 mb-8"><div><img src="/logo.png" className="h-12 object-contain object-left mb-3" alt="WaruWenJo" /><p className="font-bold text-teal-700">WaruWenJo Medical Tourism</p></div><div className="text-right"><h1 className="text-3xl font-black">INVOICE</h1><p className="font-mono text-sm text-teal-700 font-bold mt-2">{invoice.invoice_number}</p><p className="text-xs mt-2">Issued: {new Date(invoice.issue_date).toLocaleDateString()}</p></div></div><p className="font-bold mb-6">Bill to: {invoice.billing_name}</p><table className="w-full text-sm border-collapse"><thead><tr className="bg-slate-800 text-white text-xs uppercase"><th className="p-3 text-left">Description</th><th className="p-3 text-right">Qty</th><th className="p-3 text-right">Rate</th><th className="p-3 text-right">Amount</th></tr></thead><tbody>{items.map((item) => <tr key={item.id} className="border-b"><td className="p-3">{item.description}</td><td className="p-3 text-right">{item.quantity}</td><td className="p-3 text-right">{money(item.unit_price, invoice.currency)}</td><td className="p-3 text-right font-semibold">{money(item.line_total, invoice.currency)}</td></tr>)}</tbody></table><div className="ml-auto mt-8 w-full max-w-xs space-y-3 text-sm"><div className="flex justify-between border-t-2 border-slate-800 pt-3 text-base font-black"><span>Grand Total</span><span>{money(invoice.total_amount, invoice.currency)}</span></div><div className="flex justify-between font-bold text-teal-700"><span>Balance due</span><span>{money(invoice.balance_due, invoice.currency)}</span></div></div></div>}</div></div></div>;
};
export default InvoicePreview;

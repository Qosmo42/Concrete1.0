<style>
    .bee-printer-toolbar {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        flex-wrap: wrap;
    }
    .bee-paper-pill {
        padding: 5px 10px;
        border-radius: 8px;
        border: 1px solid #cbd5e1;
        background: #ffffff;
        color: #142B3B;
        font-family: 'Saira', sans-serif;
        font-size: 11px;
        font-weight: 700;
        cursor: pointer;
    }
    .bee-paper-pill.active {
        background: #142B3B;
        color: #F5B942;
        border-color: #142B3B;
    }
    .bee-custom-footer-note {
        margin-top: 12px;
        padding-top: 8px;
        border-top: 1px dashed #cbd5e1;
        text-align: center;
        font-size: 11px;
        font-weight: 600;
        color: #142B3B;
    }

    /* Thermal 80mm / 58mm adaptive invoice layout when configured in Device Management */
    body.bee-paper-80mm .actions,
    body.bee-paper-80mm .sheet { max-width: 340px !important; min-height: auto !important; }
    body.bee-paper-58mm .actions,
    body.bee-paper-58mm .sheet { max-width: 235px !important; min-height: auto !important; }

    body.bee-paper-80mm .content,
    body.bee-paper-58mm .content { padding: 14px 12px 12px !important; }
    body.bee-paper-80mm .header,
    body.bee-paper-58mm .header { flex-direction: column !important; align-items: center !important; text-align: center !important; gap: 10px !important; }
    body.bee-paper-80mm .dist-brand,
    body.bee-paper-58mm .dist-brand { flex-direction: column !important; align-items: center !important; max-width: 100% !important; }
    body.bee-paper-80mm .doc-meta,
    body.bee-paper-58mm .doc-meta { text-align: center !important; max-width: 100% !important; }
    body.bee-paper-80mm .parties,
    body.bee-paper-58mm .parties { grid-template-columns: 1fr !important; gap: 10px !important; padding: 10px !important; font-size: 10.5px !important; }
    body.bee-paper-80mm table.items,
    body.bee-paper-58mm table.items { font-size: 10px !important; }
    body.bee-paper-80mm table.items th,
    body.bee-paper-80mm table.items td,
    body.bee-paper-58mm table.items th,
    body.bee-paper-58mm table.items td { padding: 5px 3px !important; }
    body.bee-paper-80mm .summary-row,
    body.bee-paper-58mm .summary-row { flex-direction: column !important; gap: 12px !important; }
    body.bee-paper-80mm .totals-col,
    body.bee-paper-58mm .totals-col { width: 100% !important; }
    body.bee-paper-80mm .bottom-block,
    body.bee-paper-58mm .bottom-block { padding-top: 18px !important; }
    body.bee-paper-80mm .signatures,
    body.bee-paper-58mm .signatures { grid-template-columns: 1fr !important; gap: 14px !important; }
    body.bee-paper-80mm .sig-line,
    body.bee-paper-58mm .sig-line { margin-top: 18px !important; }
    body.bee-paper-80mm .invoice-footer,
    body.bee-paper-58mm .invoice-footer { padding: 10px 12px !important; flex-direction: column !important; gap: 4px !important; }

    body.bee-hide-logo .dist-logo,
    body.bee-hide-logo .dist-logo-fallback,
    body.bee-hide-logo .dist-initials { display: none !important; }
    body.bee-hide-barcode .header-barcode { display: none !important; }

    @media print {
        body.bee-paper-80mm .sheet { max-width: 80mm !important; width: 100% !important; min-height: auto !important; }
        body.bee-paper-58mm .sheet { max-width: 58mm !important; width: 100% !important; min-height: auto !important; }
    }
</style>

<script>
    (function () {
        const KEY = 'bee2bix_distributor_device_settings_v1';
        let cfg = null;
        try {
            const raw = localStorage.getItem(KEY);
            cfg = raw ? JSON.parse(raw) : null;
        } catch {}

        const printer = cfg?.printer || {};
        const savedFormat = ['a4', '80mm', '58mm'].includes(printer.paperFormat) ? printer.paperFormat : 'a4';

        function applyFormat(fmt) {
            document.body.classList.remove('bee-paper-a4', 'bee-paper-80mm', 'bee-paper-58mm');
            document.body.classList.add('bee-paper-' + fmt);
            document.querySelectorAll('.bee-paper-pill[data-fmt]').forEach((btn) => {
                btn.classList.toggle('active', btn.getAttribute('data-fmt') === fmt);
            });
            let styleEl = document.getElementById('bee-dynamic-page-size');
            if (!styleEl) {
                styleEl = document.createElement('style');
                styleEl.id = 'bee-dynamic-page-size';
                document.head.appendChild(styleEl);
            }
            if (fmt === '80mm') {
                styleEl.textContent = '@media print { @page { size: 80mm auto; margin: 2mm; } }';
            } else if (fmt === '58mm') {
                styleEl.textContent = '@media print { @page { size: 58mm auto; margin: 2mm; } }';
            } else {
                styleEl.textContent = '@media print { @page { size: A4 portrait; margin: 10mm; } }';
            }
        }

        window.addEventListener('DOMContentLoaded', function () {
            applyFormat(savedFormat);

            if (printer.showLogo === false) {
                document.body.classList.add('bee-hide-logo');
            }
            if (printer.showBarcode === false) {
                document.body.classList.add('bee-hide-barcode');
            }

            // Inject paper format switcher into top actions bar
            const actionsLeft = document.querySelector('.actions-left');
            if (actionsLeft) {
                const wrap = document.createElement('div');
                wrap.className = 'bee-printer-toolbar';
                wrap.style.marginTop = '6px';
                wrap.innerHTML =
                    '<button type="button" class="bee-paper-pill" data-fmt="a4">A4</button>' +
                    '<button type="button" class="bee-paper-pill" data-fmt="80mm">80mm</button>' +
                    '<button type="button" class="bee-paper-pill" data-fmt="58mm">58mm</button>' +
                    (printer.deviceName
                        ? '<span style="font-size:11px;color:#64748b;margin-left:4px;">Printer: <strong>' +
                          String(printer.deviceName).replace(/</g, '&lt;') +
                          '</strong></span>'
                        : '');
                actionsLeft.appendChild(wrap);
                wrap.querySelectorAll('.bee-paper-pill[data-fmt]').forEach((btn) => {
                    btn.addEventListener('click', () => applyFormat(btn.getAttribute('data-fmt')));
                });
                applyFormat(savedFormat);
            }

            // Render custom configured footer message above the Bee2Bix footer
            if (printer.footerMessage && String(printer.footerMessage).trim()) {
                const content = document.querySelector('.sheet .content');
                if (content) {
                    const note = document.createElement('div');
                    note.className = 'bee-custom-footer-note';
                    note.textContent = String(printer.footerMessage).trim();
                    content.appendChild(note);
                }
            }

            // Respect Auto-Print on Invoice Open setting from Device Management
            const alreadyAutoPrint = new URLSearchParams(window.location.search).get('print') === '1';
            if (!alreadyAutoPrint && printer.enabled !== false && printer.autoPrintInvoice === true) {
                setTimeout(function () { window.print(); }, 300);
            }
        });
    })();
</script>

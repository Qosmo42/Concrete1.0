import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bluetooth,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileDown,
  KeyRound,
  Printer,
  Send,
  Trash2,
  Unplug,
  Upload,
  Usb,
  UserPlus,
} from 'lucide-react';
import type {
  Cafe,
  CafeSettings,
  Order,
  PrinterMode,
  StaffMember,
  StaffPermission,
  SubscriptionRecord,
  SupportTicket,
} from '../../types/models';
import {
  changeOwnerCredentials,
  dbHelpers,
  generateId,
  patchDocument,
  uploadAssetFile,
} from '../../services/database';
import {
  copyToClipboardSafe,
  downloadAllTablesQrPdf,
  downloadCafeQrPdf,
  downloadCafeQrPng,
  downloadTableQrPng,
  generateQrDataUrl,
  getCafeDirectMenuUrl,
  getPublicBaseUrl,
  getStoredPublicBaseUrl,
  getTableQrUrl,
  setStoredPublicBaseUrl,
} from '../../lib/formatters';
import {
  connectBluetoothPrinter,
  connectUsbPrinter,
  disconnectPrinter,
  getPrinterCapabilityStatus,
  printKotSmart,
  subscribePrinterState,
  type ActivePrinterState,
} from '../../lib/printer';
import { SafeImage } from '../common/SafeImage';

interface OwnerQrSettingsPanelProps {
  mode: 'qr' | 'settings';
  cafe: Cafe;
  settings: CafeSettings;
  subscription: SubscriptionRecord | null;
  staffMembers?: StaffMember[];
  ownerUserId?: string;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}

const ALL_PERMISSIONS: { id: StaffPermission; label: string }[] = [
  { id: 'orders', label: 'Orders' },
  { id: 'pos', label: 'POS Billing' },
  { id: 'kot', label: 'Kitchen KOT' },
  { id: 'menu', label: 'Menu' },
  { id: 'inventory', label: 'Inventory' },
  { id: 'loyalty', label: 'Loyalty' },
  { id: 'reports', label: 'Reports' },
];

export const OwnerQrSettingsPanel: React.FC<OwnerQrSettingsPanelProps> = ({
  mode,
  cafe,
  settings,
  staffMembers = [],
  ownerUserId,
  onToast,
}) => {
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [tableCountInput, setTableCountInput] = useState(String(settings.tableCount || 8));
  const [tableQrMap, setTableQrMap] = useState<Record<number, string>>({});
  const [exportingAllPdf, setExportingAllPdf] = useState(false);
  const [copiedTable, setCopiedTable] = useState<number | null>(null);
  const [qrBaseUrlInput, setQrBaseUrlInput] = useState(() => getStoredPublicBaseUrl());
  const [qrBaseVersion, setQrBaseVersion] = useState(0);

  // Settings form state
  const [cafeName, setCafeName] = useState(cafe.name);
  const [logoUrl, setLogoUrl] = useState(cafe.logoUrl);
  const [address, setAddress] = useState(cafe.address);
  const [phone, setPhone] = useState(cafe.phone);
  const [openingHours, setOpeningHours] = useState(cafe.openingHours);
  const [isOpen, setIsOpen] = useState(cafe.isOpen);
  const [gstEnabled, setGstEnabled] = useState(Boolean(settings.gstEnabled));
  const [gstNumber, setGstNumber] = useState(settings.gstNumber || '');
  const [taxPercent, setTaxPercent] = useState(String(settings.taxPercent));
  const [servicePercent, setServicePercent] = useState(String(settings.serviceChargePercent));
  const [deliveryEnabled, setDeliveryEnabled] = useState(settings.deliveryEnabled);
  const [deliveryFee, setDeliveryFee] = useState(String(settings.deliveryFee));
  const [discountCode, setDiscountCode] = useState(settings.discountCode || '');
  const [discountPercent, setDiscountPercent] = useState(String(settings.discountPercent || 10));
  const [minPurchaseForStamp, setMinPurchaseForStamp] = useState(
    String(settings.minPurchaseForStamp ?? 0)
  );
  const [stampsRequired, setStampsRequired] = useState(
    String(settings.stampsRequiredForReward || 5)
  );

  // Printer settings & LIVE hardware connection state
  const [printerMode, setPrinterMode] = useState<PrinterMode>(settings.printerMode || 'none');
  const [printerName, setPrinterName] = useState(settings.printerName || '');
  const [printerBusy, setPrinterBusy] = useState(false);
  const [activePrinter, setActivePrinter] = useState<ActivePrinterState>({
    connected: false,
    mode: 'none',
    deviceName: '',
  });

  // Staff Accounts state
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPhone, setStaffPhone] = useState('');
  const [staffRole, setStaffRole] = useState<StaffMember['roleTitle']>('Barista');
  const [staffPassword, setStaffPassword] = useState('');
  const [staffPerms, setStaffPerms] = useState<StaffPermission[]>(['orders', 'kot', 'pos']);

  // Account Security (email / password)
  const [newLoginEmail, setNewLoginEmail] = useState(cafe.email);
  const [newLoginPassword, setNewLoginPassword] = useState('');
  const [credBusy, setCredBusy] = useState(false);

  // Support ticket state
  const [ticketSubject, setTicketSubject] = useState('');
  const [ticketMessage, setTicketMessage] = useState('');

  const activeQrBaseUrl = getPublicBaseUrl();
  const directMenuUrl = getCafeDirectMenuUrl(cafe.id, true);
  const displayMenuUrl = getCafeDirectMenuUrl(cafe.id, false);
  const isLocalOrigin = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(activeQrBaseUrl);

  const printerCaps = getPrinterCapabilityStatus();
  const hasBluetoothApi = printerCaps.bluetoothSupported;
  const hasUsbApi = printerCaps.usbSupported;
  const tableCount = Math.max(1, Math.min(200, Math.floor(Number(tableCountInput) || settings.tableCount || 8)));

  useEffect(() => subscribePrinterState(setActivePrinter), []);

  useEffect(() => {
    setTableCountInput(String(settings.tableCount || 8));
    setMinPurchaseForStamp(String(settings.minPurchaseForStamp ?? 0));
    setStampsRequired(String(settings.stampsRequiredForReward || 5));
    setPrinterMode(settings.printerMode || 'none');
    setPrinterName(settings.printerName || '');
  }, [
    settings.tableCount,
    settings.minPurchaseForStamp,
    settings.stampsRequiredForReward,
    settings.printerMode,
    settings.printerName,
  ]);

  useEffect(() => {
    generateQrDataUrl(directMenuUrl, 600).then(setQrDataUrl).catch(() => {});
  }, [directMenuUrl]);

  useEffect(() => {
    if (mode !== 'qr') return;
    let active = true;
    const count = Math.min(tableCount, 30);
    Promise.all(
      Array.from({ length: count }, (_, idx) => {
        const num = idx + 1;
        return generateQrDataUrl(getTableQrUrl(cafe.id, num), 260).then((url) => [num, url] as const);
      })
    )
      .then((entries) => {
        if (!active) return;
        const map: Record<number, string> = {};
        entries.forEach(([n, u]) => {
          map[n] = u;
        });
        setTableQrMap(map);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [mode, cafe.id, tableCount, qrBaseVersion]);

  const handleSaveQrBaseUrl = () => {
    const trimmed = qrBaseUrlInput.trim().replace(/\/+$/, '');
    if (trimmed && !/^https?:\/\//i.test(trimmed)) {
      onToast('Include https:// (e.g. https://yourcafe.netlify.app).', 'error');
      return;
    }
    const saved = setStoredPublicBaseUrl(trimmed);
    setQrBaseUrlInput(saved);
    setQrBaseVersion((v) => v + 1);
    onToast(saved ? `All QR codes updated to ${saved}` : 'QR codes reset to this live site URL.');
  };

  const handleSaveTableCount = async () => {
    const safe = Math.max(1, Math.min(200, Math.floor(Number(tableCountInput) || 1)));
    setTableCountInput(String(safe));
    await patchDocument('cafeSettings', settings.id, { tableCount: safe });
    onToast(`Generated ${safe} unique table QR codes.`);
  };

  const handleDownloadAllTablesPdf = async () => {
    setExportingAllPdf(true);
    try {
      await downloadAllTablesQrPdf(cafe, tableCount);
      onToast(`Downloaded printable PDF with Tables 1–${tableCount}.`);
    } finally {
      setExportingAllPdf(false);
    }
  };

  const handleCopyUrl = async () => {
    await copyToClipboardSafe(displayMenuUrl);
    setCopiedUrl(true);
    onToast('Permanent direct menu URL copied!');
    setTimeout(() => setCopiedUrl(false), 2500);
  };

  const handleCopyTableUrl = async (num: number) => {
    await copyToClipboardSafe(getTableQrUrl(cafe.id, num));
    setCopiedTable(num);
    onToast(`Table ${num} QR link copied!`);
    setTimeout(() => setCopiedTable(null), 2000);
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const url = await uploadAssetFile(file, `logos/${cafe.id}`);
      if (url) {
        setLogoUrl(url);
        onToast('Logo ready. Click Save Settings to publish.');
      }
    } catch {
      onToast('Could not process uploaded logo.', 'error');
    }
  };

  const handleConnectBluetooth = async () => {
    setPrinterBusy(true);
    try {
      const st = await connectBluetoothPrinter();
      setPrinterMode('bluetooth');
      setPrinterName(st.deviceName);
      await patchDocument('cafeSettings', settings.id, {
        printerMode: 'bluetooth',
        printerName: st.deviceName,
      });
      onToast(`Connected Bluetooth printer: ${st.deviceName}`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Bluetooth connection failed', 'error');
    } finally {
      setPrinterBusy(false);
    }
  };

  const handleConnectUsb = async () => {
    setPrinterBusy(true);
    try {
      const st = await connectUsbPrinter();
      setPrinterMode('usb');
      setPrinterName(st.deviceName);
      await patchDocument('cafeSettings', settings.id, {
        printerMode: 'usb',
        printerName: st.deviceName,
      });
      onToast(`Connected USB printer: ${st.deviceName}`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'USB connection failed', 'error');
    } finally {
      setPrinterBusy(false);
    }
  };

  const handleDisconnectPrinter = async () => {
    await disconnectPrinter();
    onToast('Printer disconnected.');
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    await Promise.all([
      patchDocument('cafes', cafe.id, {
        name: cafeName.trim(),
        logoUrl,
        address: address.trim(),
        phone: phone.trim(),
        openingHours: openingHours.trim(),
        isOpen,
      }),
      patchDocument('cafeSettings', settings.id, {
        gstEnabled,
        gstNumber: gstNumber.trim().toUpperCase() || undefined,
        taxPercent: Math.max(0, Number(taxPercent) || 0),
        serviceChargePercent: Math.max(0, Number(servicePercent) || 0),
        deliveryEnabled,
        deliveryFee: Math.max(0, Number(deliveryFee) || 0),
        discountCode: discountCode.trim().toUpperCase() || undefined,
        discountPercent: Math.max(0, Number(discountPercent) || 0),
        minPurchaseForStamp: Math.max(0, Number(minPurchaseForStamp) || 0),
        stampsRequiredForReward: Math.max(1, Number(stampsRequired) || 5),
        printerMode,
        printerName: printerName.trim() || undefined,
      }),
    ]);
    onToast('Settings, stamp rules, and printer preferences saved.');
  };

  const handleTestKotPrint = async () => {
    const sampleOrder: Order = {
      id: 'test_kot',
      orderNumber: 'TEST-01',
      kotNumber: 'K-TEST',
      cafeId: cafe.id,
      customerName: 'Printer Test',
      customerUsername: 'test01',
      customerMobile: '',
      orderType: 'dine_in',
      tableNumber: '1',
      items: [
        {
          menuItemId: 'sample',
          name: 'Cappuccino (Test)',
          basePrice: 180,
          quantity: 1,
          isVeg: true,
          selectedCustomisations: [],
          selectedAddOns: [],
          lineTotal: 180,
        },
      ],
      subtotal: 180,
      discountAmount: 0,
      taxAmount: 0,
      serviceChargeAmount: 0,
      deliveryFee: 0,
      total: 180,
      paymentMethod: 'cash',
      paymentStatus: 'paid',
      status: 'Preparing',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    try {
      const method = await printKotSmart(sampleOrder, cafe, printerMode);
      onToast(
        method === 'pdf'
          ? 'Downloaded 58mm thermal KOT PDF preview.'
          : `Test KOT sent directly to ${method.toUpperCase()} printer!`
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Test print failed', 'error');
    }
  };

  const handleSaveStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!staffName.trim() || !staffEmail.trim()) return;
    const now = new Date().toISOString();
    const record: StaffMember = {
      id: generateId('stf'),
      cafeId: cafe.id,
      name: staffName.trim(),
      email: staffEmail.trim().toLowerCase(),
      phone: staffPhone.trim(),
      roleTitle: staffRole,
      passwordHash: staffPassword.trim() || 'staff123',
      permissions: staffPerms,
      active: true,
      createdAt: now,
      updatedAt: now,
    };
    await dbHelpers.saveStaff(record);
    setStaffName('');
    setStaffEmail('');
    setStaffPhone('');
    setStaffPassword('');
    onToast(`Added staff member "${record.name}" (${record.roleTitle}).`);
  };

  const toggleStaffPerm = (perm: StaffPermission) => {
    setStaffPerms((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm]
    );
  };

  const handleUpdateCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ownerUserId) {
      onToast('Owner session not found.', 'error');
      return;
    }
    if (newLoginPassword && newLoginPassword.length < 6) {
      onToast('New password must be at least 6 characters.', 'error');
      return;
    }
    setCredBusy(true);
    try {
      await changeOwnerCredentials(
        ownerUserId,
        cafe.id,
        newLoginEmail.trim() || undefined,
        newLoginPassword.trim() || undefined
      );
      setNewLoginPassword('');
      onToast('Cafe login credentials updated successfully.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to update login details', 'error');
    } finally {
      setCredBusy(false);
    }
  };



  const handleSubmitTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ticketSubject.trim() || !ticketMessage.trim()) return;
    const now = new Date().toISOString();
    const ticket: SupportTicket = {
      id: generateId('tkt'),
      cafeId: cafe.id,
      cafeName: cafe.name,
      ownerEmail: cafe.email,
      subject: ticketSubject.trim(),
      message: ticketMessage.trim(),
      status: 'open',
      createdAt: now,
      updatedAt: now,
    };
    await dbHelpers.saveTicket(ticket);
    setTicketSubject('');
    setTicketMessage('');
    onToast('Support request submitted to CremaStamp Support.');
  };

  if (mode === 'qr') {
    return (
      <div className="space-y-6">
        {/* Main Direct Cafe QR + Table Count Setup */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white border border-[#E8DFD3] rounded-2xl p-6 flex flex-col items-center text-center">
            <p className="text-xs font-semibold text-[#2E6F4E]">
              Master Menu QR Code
            </p>
            <h3 className="font-display text-2xl font-semibold text-[#2C1E16] mt-1">
              {cafe.name}
            </h3>
            <p className="text-xs text-[#6B472E] mt-1">
              Use this for takeaway counters or print table-specific QRs below.
            </p>

            <div className="my-5 p-3.5 bg-[#FAF6F0] border border-[#E8DFD3] rounded-2xl">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`Master QR code for ${cafe.name}`}
                  className="w-48 h-48 rounded-xl bg-white"
                />
              ) : (
                <div className="w-48 h-48 rounded-xl bg-[#F2EAE0] animate-pulse" />
              )}
            </div>

            <p className="w-full mb-3 px-2.5 py-1.5 rounded-lg bg-[#FAF6F0] border border-[#E8DFD3] font-mono text-[11px] text-[#6B472E] break-all">
              {displayMenuUrl}
            </p>

            <div className="grid grid-cols-2 gap-2 w-full">
              <button
                type="button"
                onClick={async () => {
                  try {
                    await downloadCafeQrPng(cafe);
                  } catch {
                    onToast('Could not download QR PNG.', 'error');
                  }
                }}
                className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-[#4A2E1B] text-[#FAF6F0] text-xs font-semibold cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                PNG
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await downloadCafeQrPdf(cafe);
                  } catch {
                    onToast('Could not download Standee PDF.', 'error');
                  }
                }}
                className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-[#2E6F4E] text-white text-xs font-semibold cursor-pointer"
              >
                <FileDown className="w-3.5 h-3.5" />
                Standee PDF
              </button>
            </div>
            <button
              type="button"
              onClick={handleCopyUrl}
              className="mt-2 w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border border-[#E8DFD3] text-[#4A2E1B] text-xs font-semibold cursor-pointer"
            >
              {copiedUrl ? <Check className="w-3.5 h-3.5 text-[#2E6F4E]" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedUrl ? 'Menu URL Copied' : 'Copy Master Menu URL'}
            </button>
          </div>

          <div className="lg:col-span-7 bg-white border border-[#E8DFD3] rounded-2xl p-6 space-y-4">
            <div>
              <h4 className="font-display text-xl font-semibold text-[#2C1E16]">
                Per-Table Unique QR Generator
              </h4>
              <p className="text-sm text-[#6B472E] mt-1 leading-relaxed">
                Enter how many tables your cafe has. Every table gets its own permanent QR code that automatically fills the Table Number when scanned — customers never type it.
              </p>
            </div>

            <div className="flex flex-wrap items-end gap-3 pt-1">
              <div>
                <label className="block text-xs font-semibold text-[#6B472E] mb-1">
                  Total Number of Tables
                </label>
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={tableCountInput}
                  onChange={(e) => setTableCountInput(e.target.value)}
                  className="w-28 rounded-xl border border-[#E8DFD3] px-3 py-2 text-sm font-mono font-semibold"
                />
              </div>
              <button
                type="button"
                onClick={handleSaveTableCount}
                className="px-4 py-2.5 rounded-xl bg-[#4A2E1B] text-[#FAF6F0] text-xs font-semibold hover:bg-[#2C1E16] cursor-pointer"
              >
                Save & Generate QRs
              </button>
              <button
                type="button"
                disabled={exportingAllPdf}
                onClick={handleDownloadAllTablesPdf}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#2E6F4E] text-white text-xs font-semibold hover:bg-[#23593D] disabled:opacity-50 cursor-pointer"
              >
                <FileDown className="w-4 h-4" />
                {exportingAllPdf ? 'Building PDF...' : `Download All (${tableCount} Tables PDF)`}
              </button>
            </div>

            <div className="pt-3 border-t border-[#F2EAE0] space-y-2">
              <label className="block text-xs font-semibold text-[#6B472E]">
                Public Website URL for QR Codes {isLocalOrigin ? '(Enter your live Netlify URL before printing!)' : '(Auto-detected)'}
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="url"
                  value={qrBaseUrlInput}
                  onChange={(e) => setQrBaseUrlInput(e.target.value)}
                  placeholder={typeof window !== 'undefined' ? window.location.origin : 'https://yourcafe.netlify.app'}
                  className="flex-1 min-w-[200px] rounded-xl border border-[#E8DFD3] px-3 py-2 text-xs font-mono"
                />
                <button
                  type="button"
                  onClick={handleSaveQrBaseUrl}
                  className="px-3.5 py-2 rounded-xl bg-[#4A2E1B] text-[#FAF6F0] text-xs font-semibold hover:bg-[#2C1E16] cursor-pointer"
                >
                  Apply Domain
                </button>
                {qrBaseUrlInput && (
                  <button
                    type="button"
                    onClick={() => {
                      setQrBaseUrlInput('');
                      setStoredPublicBaseUrl('');
                      setQrBaseVersion((v) => v + 1);
                      onToast('QR codes reset to this live site URL.');
                    }}
                    className="px-3 py-2 rounded-xl border border-[#E8DFD3] text-xs font-semibold text-[#6B472E] hover:bg-[#FAF6F0] cursor-pointer"
                  >
                    Use Current
                  </button>
                )}
              </div>
              <p className="text-[11px] text-[#8B654B]">
                Once deployed on Netlify (or your custom domain), QR codes automatically point to that public link.
              </p>
            </div>

            <div className="pt-3 border-t border-[#F2EAE0] flex flex-wrap items-center gap-4">
              <Link
                to={`/cafe/${cafe.id}?qr=1&table=1`}
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#2E6F4E] hover:underline"
              >
                Test Table 1 QR Experience
                <ExternalLink className="w-4 h-4" />
              </Link>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6B472E] hover:text-[#2C1E16] cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Print This Page
              </button>
            </div>
          </div>
        </div>

        {/* Grid of Unique Table QRs */}
        <div className="bg-white border border-[#E8DFD3] rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h4 className="font-display text-lg font-semibold text-[#2C1E16]">
              Table QR Codes (Tables 1 – {tableCount})
            </h4>
            {tableCount > 30 && (
              <span className="text-xs text-[#8B654B]">
                Showing first 30 previews · All {tableCount} included in bulk PDF
              </span>
            )}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
            {Array.from({ length: Math.min(tableCount, 30) }, (_, idx) => {
              const num = idx + 1;
              return (
                <div
                  key={num}
                  className="bg-[#FAF6F0] border border-[#E8DFD3] rounded-xl p-3 flex flex-col items-center text-center gap-2"
                >
                  <span className="font-mono text-xs font-bold text-[#FAF6F0] bg-[#4A2E1B] px-3 py-0.5 rounded-full">
                    TABLE {num}
                  </span>
                  {tableQrMap[num] ? (
                    <img
                      src={tableQrMap[num]}
                      alt={`Table ${num} QR`}
                      className="w-28 h-28 rounded-lg bg-white p-1"
                    />
                  ) : (
                    <div className="w-28 h-28 rounded-lg bg-[#F2EAE0] animate-pulse" />
                  )}
                  <div className="flex items-center gap-1.5 w-full">
                    <button
                      type="button"
                      onClick={() => downloadTableQrPng(cafe, num)}
                      className="flex-1 py-1.5 rounded-lg bg-white border border-[#E8DFD3] text-[11px] font-semibold text-[#4A2E1B] hover:bg-[#F2EAE0] cursor-pointer"
                    >
                      PNG
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopyTableUrl(num)}
                      className="flex-1 py-1.5 rounded-lg bg-white border border-[#E8DFD3] text-[11px] font-semibold text-[#2E6F4E] hover:bg-[#F3F9F5] cursor-pointer"
                    >
                      {copiedTable === num ? 'Copied' : 'Link'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Cafe Profile, GST & Printer Settings */}
      <form
        onSubmit={handleSaveSettings}
        className="bg-white border border-[#E8DFD3] rounded-2xl p-6 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <SafeImage
              src={logoUrl}
              alt={`${cafe.name} logo`}
              className="w-12 h-12 rounded-xl object-cover border border-[#E8DFD3]"
            />
            <div>
              <h3 className="font-display text-xl font-semibold text-[#2C1E16]">
                Cafe Profile, GST & Printer Settings
              </h3>
              <p className="text-xs text-[#8B654B]">
                Permanent Cafe ID: <span className="font-mono">{cafe.id}</span>
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E8DFD3] bg-[#FAF6F0] text-xs font-semibold text-[#4A2E1B] cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              Update Logo
              <input type="file" accept="image/*" className="hidden" onChange={handleLogoUpload} />
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={isOpen}
                onChange={(e) => setIsOpen(e.target.checked)}
                className="accent-[#2E6F4E] w-4 h-4"
              />
              <span className={isOpen ? 'text-[#2E6F4E]' : 'text-[#9B3426]'}>
                {isOpen ? 'Open for Ordering' : 'Temporarily Closed'}
              </span>
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-[#6B472E] mb-1">Cafe Name</label>
            <input
              type="text"
              value={cafeName}
              onChange={(e) => setCafeName(e.target.value)}
              className="w-full rounded-lg border border-[#E8DFD3] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#6B472E] mb-1">Opening Hours</label>
            <input
              type="text"
              value={openingHours}
              onChange={(e) => setOpeningHours(e.target.value)}
              className="w-full rounded-lg border border-[#E8DFD3] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#6B472E] mb-1">Phone</label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full rounded-lg border border-[#E8DFD3] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#6B472E] mb-1">Address</label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full rounded-lg border border-[#E8DFD3] px-3 py-2 text-sm"
            />
          </div>
        </div>

        {/* GST & Billing Rules */}
        <div className="pt-4 border-t border-[#F2EAE0] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 text-sm font-semibold text-[#2C1E16] cursor-pointer">
              <input
                type="checkbox"
                checked={gstEnabled}
                onChange={(e) => setGstEnabled(e.target.checked)}
                className="accent-[#2E6F4E] w-4 h-4"
              />
              Enable GST Billing (Optional)
            </label>
            {gstEnabled && (
              <input
                type="text"
                value={gstNumber}
                onChange={(e) => setGstNumber(e.target.value)}
                placeholder="GSTIN (e.g. 27AABCU9603R1ZM)"
                className="rounded-lg border border-[#E8DFD3] px-3 py-1.5 text-xs font-mono uppercase w-64"
              />
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#6B472E] mb-1">
                {gstEnabled ? 'GST %' : 'Tax %'}
              </label>
              <input
                type="number"
                step="0.5"
                value={taxPercent}
                onChange={(e) => setTaxPercent(e.target.value)}
                className="w-full rounded-lg border border-[#E8DFD3] px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#6B472E] mb-1">
                Service Charge %
              </label>
              <input
                type="number"
                step="0.5"
                value={servicePercent}
                onChange={(e) => setServicePercent(e.target.value)}
                className="w-full rounded-lg border border-[#E8DFD3] px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#6B472E] mb-1">Promo Code</label>
              <input
                type="text"
                value={discountCode}
                onChange={(e) => setDiscountCode(e.target.value)}
                className="w-full rounded-lg border border-[#E8DFD3] px-3 py-2 text-sm uppercase font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#6B472E] mb-1">Discount %</label>
              <input
                type="number"
                value={discountPercent}
                onChange={(e) => setDiscountPercent(e.target.value)}
                className="w-full rounded-lg border border-[#E8DFD3] px-3 py-2 text-sm font-mono"
              />
            </div>
          </div>
        </div>

          {/* Loyalty Auto-Stamp Rules */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-[#F2EAE0]">
            <div>
              <label className="block text-xs font-semibold text-[#2E6F4E] mb-1">
                Minimum Bill Amount for Stamp ({settings.currencySymbol || '₹'})
              </label>
              <input
                type="number"
                min={0}
                value={minPurchaseForStamp}
                onChange={(e) => setMinPurchaseForStamp(e.target.value)}
                className="w-full rounded-lg border border-[#CFE4D7] px-3 py-2 text-sm font-mono"
              />
              <p className="text-[11px] text-[#8B654B] mt-1">
                Orders at or above this amount automatically credit 1 stamp when approved.
              </p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#6B472E] mb-1">
                Stamps Required for Gift
              </label>
              <input
                type="number"
                min={1}
                max={30}
                value={stampsRequired}
                onChange={(e) => setStampsRequired(e.target.value)}
                className="w-full rounded-lg border border-[#E8DFD3] px-3 py-2 text-sm font-mono"
              />
            </div>
          </div>

        {/* Real Hardware Thermal Printer Connection */}
        <div className="pt-4 border-t border-[#F2EAE0] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="font-display text-base font-semibold text-[#2C1E16]">
                Thermal KOT & Bill Printer
              </h4>
              <p className="text-xs text-[#8B654B]">
                {activePrinter.connected
                  ? `Connected via ${activePrinter.mode.toUpperCase()}: ${activePrinter.deviceName}`
                  : 'Connect a Bluetooth or USB ESC/POS thermal printer, or use No Printer (PDF mode).'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {activePrinter.connected && (
                <button
                  type="button"
                  onClick={handleDisconnectPrinter}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E7B8B2] text-xs font-semibold text-[#9B3426] hover:bg-[#FFF5F5] cursor-pointer"
                >
                  <Unplug className="w-3.5 h-3.5" />
                  Disconnect
                </button>
              )}
              <button
                type="button"
                onClick={handleTestKotPrint}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E8DFD3] text-xs font-semibold text-[#4A2E1B] hover:bg-[#FAF6F0] cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Test Print KOT
              </button>
            </div>
          </div>
          {printerCaps.blockedByPolicy && (
            <div className="rounded-xl bg-[#FFF9F2] border border-[#EAD4BA] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-[#7A4419]">
              <p className="leading-relaxed">
                <strong>Preview frame restriction:</strong> Bluetooth and USB pairing are blocked inside
                this embedded preview window. Open CremaStamp directly in a new Chrome/Edge tab to pair your
                thermal printer, or use <strong>No Printer (PDF Mode)</strong> here.
              </p>
              {typeof window !== 'undefined' && (
                <a
                  href={window.location.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#4A2E1B] text-[#FAF6F0] font-semibold hover:bg-[#2C1E16] whitespace-nowrap shrink-0"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Open in New Tab
                </a>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {(
              [
                { id: 'none', label: 'No Printer (PDF Mode)', icon: Printer, note: 'Downloads/prints 58mm PDF' },
                {
                  id: 'usb',
                  label: 'USB Thermal Printer',
                  icon: Usb,
                  note: !hasUsbApi
                    ? 'Needs Chrome/Edge desktop'
                    : !printerCaps.usbAllowed
                    ? 'Open in new tab to pair USB'
                    : 'WebUSB ready (Chrome/Edge)',
                },
                {
                  id: 'bluetooth',
                  label: 'Bluetooth Printer',
                  icon: Bluetooth,
                  note: !hasBluetoothApi
                    ? 'Needs Chrome/Edge over HTTPS'
                    : !printerCaps.bluetoothAllowed
                    ? 'Open in new tab to pair BLE'
                    : 'Web Bluetooth ready (Chrome/Edge)',
                },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              const active = printerMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPrinterMode(opt.id)}
                  className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                    active ? 'bg-[#F3F9F5] border-[#2E6F4E]' : 'bg-[#FAF6F0] border-[#E8DFD3]'
                  }`}
                >
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#2C1E16]">
                    <Icon className="w-4 h-4 text-[#2E6F4E]" />
                    {opt.label}
                  </div>
                  <p className="text-[11px] text-[#8B654B] mt-1">{opt.note}</p>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={printerBusy}
              onClick={handleConnectBluetooth}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#2E6F4E] text-white text-xs font-semibold hover:bg-[#23593D] disabled:opacity-50 cursor-pointer"
            >
              <Bluetooth className="w-3.5 h-3.5" />
              {activePrinter.connected && activePrinter.mode === 'bluetooth'
                ? `Reconnect Bluetooth`
                : 'Connect Bluetooth Printer'}
            </button>
            <button
              type="button"
              disabled={printerBusy}
              onClick={handleConnectUsb}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#4A2E1B] text-[#FAF6F0] text-xs font-semibold hover:bg-[#2C1E16] disabled:opacity-50 cursor-pointer"
            >
              <Usb className="w-3.5 h-3.5" />
              {activePrinter.connected && activePrinter.mode === 'usb'
                ? `Reconnect USB`
                : 'Connect USB Printer'}
            </button>
            {printerMode !== 'none' && (
              <input
                type="text"
                value={printerName}
                onChange={(e) => setPrinterName(e.target.value)}
                placeholder="Printer label / model (e.g., Epson TM-T82)"
                className="flex-1 min-w-[180px] max-w-xs rounded-lg border border-[#E8DFD3] px-3 py-2 text-xs"
              />
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-[#F2EAE0]">
          <div className="flex items-center gap-4">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#2C1E16] cursor-pointer">
              <input
                type="checkbox"
                checked={deliveryEnabled}
                onChange={(e) => setDeliveryEnabled(e.target.checked)}
                className="accent-[#2E6F4E] w-4 h-4"
              />
              Enable Delivery Orders
            </label>
            {deliveryEnabled && (
              <div className="flex items-center gap-1.5 text-xs">
                <span className="text-[#6B472E]">Delivery Fee:</span>
                <input
                  type="number"
                  value={deliveryFee}
                  onChange={(e) => setDeliveryFee(e.target.value)}
                  className="w-20 rounded-lg border border-[#E8DFD3] px-2 py-1 font-mono"
                />
              </div>
            )}
          </div>
          <button
            type="submit"
            className="px-5 py-2.5 rounded-xl bg-[#4A2E1B] text-[#FAF6F0] text-xs font-semibold hover:bg-[#2C1E16] cursor-pointer"
          >
            Save Settings
          </button>
        </div>
      </form>

      {/* Staff Accounts & Permissions */}
      <div className="bg-white border border-[#E8DFD3] rounded-2xl p-6 space-y-4">
        <div>
          <h3 className="font-display text-xl font-semibold text-[#2C1E16]">
            Staff Accounts & Permissions ({staffMembers.length})
          </h3>
          <p className="text-xs text-[#8B654B]">
            Add managers, cashiers, baristas, or kitchen staff with controlled module access.
          </p>
        </div>

        <div className="divide-y divide-[#F2EAE0]">
          {staffMembers.length === 0 ? (
            <p className="py-4 text-xs text-[#8B654B]">No staff accounts added yet.</p>
          ) : (
            staffMembers.map((stf) => (
              <div key={stf.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-[#2C1E16]">
                    {stf.name}{' '}
                    <span className="text-xs font-normal text-[#8B654B]">· {stf.roleTitle}</span>
                  </p>
                  <p className="text-xs font-mono text-[#6B472E]">
                    {stf.email} · {stf.phone || '—'}
                  </p>
                  <p className="text-[11px] text-[#2E6F4E] mt-0.5">
                    Access: {stf.permissions.join(', ')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => dbHelpers.deleteStaff(stf.id)}
                  className="p-2 rounded-lg border border-[#E7B8B2] text-[#9B3426] hover:bg-[#FFF5F5] cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>

        <form onSubmit={handleSaveStaff} className="pt-4 border-t border-[#F2EAE0] space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <input
              type="text"
              required
              value={staffName}
              onChange={(e) => setStaffName(e.target.value)}
              placeholder="Staff name *"
              className="rounded-lg border border-[#E8DFD3] px-3 py-2 text-xs"
            />
            <input
              type="email"
              required
              value={staffEmail}
              onChange={(e) => setStaffEmail(e.target.value)}
              placeholder="Staff email *"
              className="rounded-lg border border-[#E8DFD3] px-3 py-2 text-xs"
            />
            <input
              type="tel"
              value={staffPhone}
              onChange={(e) => setStaffPhone(e.target.value)}
              placeholder="Mobile number"
              className="rounded-lg border border-[#E8DFD3] px-3 py-2 text-xs"
            />
            <select
              value={staffRole}
              onChange={(e) => setStaffRole(e.target.value as StaffMember['roleTitle'])}
              className="rounded-lg border border-[#E8DFD3] px-3 py-2 text-xs bg-white"
            >
              <option value="Manager">Manager</option>
              <option value="Cashier">Cashier</option>
              <option value="Barista">Barista</option>
              <option value="Kitchen Staff">Kitchen Staff</option>
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="password"
              value={staffPassword}
              onChange={(e) => setStaffPassword(e.target.value)}
              placeholder="Temp password (optional)"
              className="rounded-lg border border-[#E8DFD3] px-3 py-1.5 text-xs w-48"
            />
            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              {ALL_PERMISSIONS.map((perm) => (
                <label key={perm.id} className="inline-flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={staffPerms.includes(perm.id)}
                    onChange={() => toggleStaffPerm(perm.id)}
                    className="accent-[#2E6F4E]"
                  />
                  {perm.label}
                </label>
              ))}
            </div>
            <button
              type="submit"
              className="ml-auto inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#2E6F4E] text-white text-xs font-semibold hover:bg-[#23593D] cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" />
              Add Staff
            </button>
          </div>
        </form>
      </div>

      {/* Account Security: Change Cafe Login Email & Password */}
      <form
        onSubmit={handleUpdateCredentials}
        className="bg-white border border-[#E8DFD3] rounded-2xl p-6 space-y-4"
      >
        <div className="flex items-center gap-2">
          <KeyRound className="w-5 h-5 text-[#4A2E1B]" />
          <div>
            <h3 className="font-display text-lg font-semibold text-[#2C1E16]">
              Account Login & Password
            </h3>
            <p className="text-xs text-[#8B654B]">
              Change the email or password used to sign in to this cafe dashboard.
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-[#6B472E] mb-1">Login Email</label>
            <input
              type="email"
              value={newLoginEmail}
              onChange={(e) => setNewLoginEmail(e.target.value)}
              className="w-full rounded-lg border border-[#E8DFD3] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#6B472E] mb-1">
              New Password (leave blank to keep current)
            </label>
            <input
              type="password"
              value={newLoginPassword}
              onChange={(e) => setNewLoginPassword(e.target.value)}
              placeholder="Minimum 6 characters"
              className="w-full rounded-lg border border-[#E8DFD3] px-3 py-2 text-sm"
            />
          </div>
        </div>
        <button
          type="submit"
          disabled={credBusy}
          className="px-4 py-2 rounded-xl bg-[#4A2E1B] text-[#FAF6F0] text-xs font-semibold hover:bg-[#2C1E16] disabled:opacity-60 cursor-pointer"
        >
          Update Login Credentials
        </button>
      </form>



      {/* Support Request to Super Admin */}
      <form
        onSubmit={handleSubmitTicket}
        className="bg-white border border-[#E8DFD3] rounded-2xl p-6 space-y-3.5"
      >
        <h3 className="font-display text-lg font-semibold text-[#2C1E16]">
          Contact CremaStamp Support
        </h3>
        <input
          type="text"
          required
          value={ticketSubject}
          onChange={(e) => setTicketSubject(e.target.value)}
          placeholder="Subject (e.g., Custom domain, billing question)"
          className="w-full rounded-lg border border-[#E8DFD3] px-3 py-2 text-sm"
        />
        <textarea
          rows={3}
          required
          value={ticketMessage}
          onChange={(e) => setTicketMessage(e.target.value)}
          placeholder="Describe how our team can help..."
          className="w-full rounded-lg border border-[#E8DFD3] px-3 py-2 text-sm"
        />
        <button
          type="submit"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#2E6F4E] text-white text-xs font-semibold hover:bg-[#23593D] cursor-pointer"
        >
          <Send className="w-3.5 h-3.5" />
          Send Support Ticket
        </button>
      </form>
    </div>
  );
};

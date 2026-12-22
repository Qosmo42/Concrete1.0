import type { Cafe, Order, PrinterMode } from '../types/models';
import { formatDateTime, printThermalKot } from './formatters';

export interface ActivePrinterState {
  connected: boolean;
  mode: PrinterMode;
  deviceName: string;
}

interface UsbEndpointLike {
  endpointNumber: number;
  direction: string;
  type: string;
}

interface UsbDeviceLike {
  productName?: string;
  manufacturerName?: string;
  opened: boolean;
  configuration?: {
    interfaces: {
      interfaceNumber: number;
      alternate: { endpoints: UsbEndpointLike[] };
    }[];
  };
  open: () => Promise<void>;
  close: () => Promise<void>;
  selectConfiguration: (num: number) => Promise<void>;
  claimInterface: (num: number) => Promise<void>;
  transferOut: (endpointNumber: number, data: BufferSource) => Promise<unknown>;
}

interface BleCharacteristicLike {
  properties: { write?: boolean; writeWithoutResponse?: boolean };
  writeValue: (val: BufferSource) => Promise<void>;
  writeValueWithoutResponse?: (val: BufferSource) => Promise<void>;
}

interface BleDeviceLike {
  name?: string;
  gatt?: {
    connected: boolean;
    connect: () => Promise<{
      getPrimaryServices: () => Promise<{
        getCharacteristics: () => Promise<BleCharacteristicLike[]>;
      }[]>;
    }>;
    disconnect: () => void;
  };
}

let btDevice: BleDeviceLike | null = null;
let btCharacteristic: BleCharacteristicLike | null = null;
let usbDevice: UsbDeviceLike | null = null;
let usbEndpointNumber: number | null = null;

const listeners = new Set<(state: ActivePrinterState) => void>();

function notifyListeners() {
  const snap = getActivePrinterState();
  listeners.forEach((fn) => fn(snap));
}

export function subscribePrinterState(fn: (state: ActivePrinterState) => void): () => void {
  listeners.add(fn);
  fn(getActivePrinterState());
  return () => listeners.delete(fn);
}

export function getActivePrinterState(): ActivePrinterState {
  if (btDevice?.gatt?.connected && btCharacteristic) {
    return {
      connected: true,
      mode: 'bluetooth',
      deviceName: btDevice.name || 'Bluetooth Thermal Printer',
    };
  }
  if (usbDevice?.opened && usbEndpointNumber !== null) {
    return {
      connected: true,
      mode: 'usb',
      deviceName:
        [usbDevice.manufacturerName, usbDevice.productName].filter(Boolean).join(' ') ||
        'USB Thermal Printer',
    };
  }
  return {
    connected: false,
    mode: 'none',
    deviceName: '',
  };
}

interface PermissionsPolicyLike {
  allowsFeature?: (feature: string) => boolean;
}

function getDocumentPolicy(): PermissionsPolicyLike | null {
  if (typeof document === 'undefined') return null;
  const doc = document as unknown as {
    permissionsPolicy?: PermissionsPolicyLike;
    featurePolicy?: PermissionsPolicyLike;
  };
  return doc.permissionsPolicy || doc.featurePolicy || null;
}

export function isEmbeddedFrame(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function isWebBluetoothSupported(): boolean {
  return typeof navigator !== 'undefined' && 'bluetooth' in navigator;
}

export function isWebUsbSupported(): boolean {
  return typeof navigator !== 'undefined' && 'usb' in navigator;
}

export function isBluetoothAllowedByPolicy(): boolean {
  if (!isWebBluetoothSupported()) return false;
  const policy = getDocumentPolicy();
  if (policy?.allowsFeature) {
    try {
      return policy.allowsFeature('bluetooth');
    } catch {
      return true;
    }
  }
  return true;
}

export function isUsbAllowedByPolicy(): boolean {
  if (!isWebUsbSupported()) return false;
  const policy = getDocumentPolicy();
  if (policy?.allowsFeature) {
    try {
      return policy.allowsFeature('usb');
    } catch {
      return true;
    }
  }
  return true;
}

export function getPrinterCapabilityStatus() {
  const bluetoothSupported = isWebBluetoothSupported();
  const usbSupported = isWebUsbSupported();
  const bluetoothAllowed = isBluetoothAllowedByPolicy();
  const usbAllowed = isUsbAllowedByPolicy();
  return {
    bluetoothSupported,
    bluetoothAllowed,
    usbSupported,
    usbAllowed,
    embedded: isEmbeddedFrame(),
    blockedByPolicy:
      (bluetoothSupported && !bluetoothAllowed) || (usbSupported && !usbAllowed),
  };
}

function formatHardwareError(err: unknown, channel: 'Bluetooth' | 'USB'): Error {
  const msg = err instanceof Error ? err.message : String(err || '');
  const lower = msg.toLowerCase();
  if (
    lower.includes('permissions policy') ||
    lower.includes('feature policy') ||
    lower.includes('disallowed') ||
    (err as { name?: string })?.name === 'SecurityError'
  ) {
    return new Error(
      `${channel} access is blocked inside this embedded preview frame. Open CremaStamp directly in a new Chrome/Edge tab to pair your ${channel} thermal printer, or use No Printer (58mm PDF Print) mode here.`
    );
  }
  if ((err as { name?: string })?.name === 'NotFoundError' || lower.includes('cancelled')) {
    return new Error(`No ${channel} printer selected.`);
  }
  return err instanceof Error ? err : new Error(`${channel} connection failed.`);
}

export async function connectBluetoothPrinter(): Promise<ActivePrinterState> {
  if (!isWebBluetoothSupported()) {
    throw new Error(
      'Web Bluetooth is not supported in this browser. Open CremaStamp in Chrome/Edge on desktop or Android to pair a Bluetooth thermal printer.'
    );
  }
  if (!isBluetoothAllowedByPolicy()) {
    throw new Error(
      'Bluetooth access is blocked inside this embedded preview frame. Open CremaStamp directly in a new Chrome/Edge tab to pair your Bluetooth thermal printer, or use No Printer (58mm PDF Print) mode here.'
    );
  }

  const nav = navigator as unknown as {
    bluetooth: {
      requestDevice: (opts: Record<string, unknown>) => Promise<BleDeviceLike>;
    };
  };

  // Common ESC/POS printer BLE service UUIDs
  const commonServices = [
    '000018f0-0000-1000-8000-00805f9b34fb',
    'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
    '49535343-fe7d-4ae5-8fa9-9fafd205e455',
    '0000ff00-0000-1000-8000-00805f9b34fb',
    '0000ffe0-0000-1000-8000-00805f9b34fb',
  ];

  let device: BleDeviceLike;
  try {
    device = await nav.bluetooth.requestDevice({
      acceptAllDevices: true,
      optionalServices: commonServices,
    });
  } catch (err) {
    throw formatHardwareError(err, 'Bluetooth');
  }

  if (!device.gatt) {
    throw new Error('Selected Bluetooth device does not support GATT serial printing.');
  }

  const server = await device.gatt.connect();
  const services = await server.getPrimaryServices();
  let writable: BleCharacteristicLike | null = null;

  for (const svc of services) {
    const chars = await svc.getCharacteristics();
    for (const c of chars) {
      if (c.properties?.write || c.properties?.writeWithoutResponse) {
        writable = c;
        break;
      }
    }
    if (writable) break;
  }

  if (!writable) {
    device.gatt.disconnect();
    throw new Error('Connected to device, but no writable printer characteristic was found.');
  }

  await disconnectPrinter();
  btDevice = device;
  btCharacteristic = writable;
  notifyListeners();
  return getActivePrinterState();
}

export async function connectUsbPrinter(): Promise<ActivePrinterState> {
  if (!isWebUsbSupported()) {
    throw new Error(
      'WebUSB is not supported in this browser. Open CremaStamp in Chrome/Edge to connect a USB thermal printer.'
    );
  }
  if (!isUsbAllowedByPolicy()) {
    throw new Error(
      'USB access is blocked inside this embedded preview frame. Open CremaStamp directly in a new Chrome/Edge tab to connect your USB thermal printer, or use No Printer (58mm PDF Print) mode here.'
    );
  }

  const nav = navigator as unknown as {
    usb: {
      requestDevice: (opts: Record<string, unknown>) => Promise<UsbDeviceLike>;
    };
  };

  let device: UsbDeviceLike;
  try {
    device = await nav.usb.requestDevice({ filters: [] });
  } catch (err) {
    throw formatHardwareError(err, 'USB');
  }

  await device.open();
  if (!device.configuration) {
    await device.selectConfiguration(1);
  }

  const iface =
    device.configuration?.interfaces.find((i) =>
      i.alternate.endpoints.some((e) => e.direction === 'out')
    ) || device.configuration?.interfaces[0];

  if (!iface) {
    await device.close();
    throw new Error('No writable USB printer interface found.');
  }

  await device.claimInterface(iface.interfaceNumber);
  const outEp = iface.alternate.endpoints.find((e) => e.direction === 'out');
  if (!outEp) {
    await device.close();
    throw new Error('No OUT endpoint found on the selected USB device.');
  }

  await disconnectPrinter();
  usbDevice = device;
  usbEndpointNumber = outEp.endpointNumber;
  notifyListeners();
  return getActivePrinterState();
}

export async function disconnectPrinter(): Promise<void> {
  if (btDevice?.gatt?.connected) {
    try {
      btDevice.gatt.disconnect();
    } catch {
      // ignore disconnect errors
    }
  }
  btDevice = null;
  btCharacteristic = null;

  if (usbDevice?.opened) {
    try {
      await usbDevice.close();
    } catch {
      // ignore close errors
    }
  }
  usbDevice = null;
  usbEndpointNumber = null;
  notifyListeners();
}

function encodeEscPosKot(order: Order, cafe: Cafe): Uint8Array {
  const encoder = new TextEncoder();
  const lines: string[] = [
    '================================',
    cafe.name.toUpperCase().slice(0, 32),
    'KITCHEN ORDER TICKET',
    '--------------------------------',
    `KOT: ${order.kotNumber || order.orderNumber}`,
    `Order: ${order.orderNumber}`,
    `Time: ${formatDateTime(order.createdAt)}`,
    `Type: ${order.orderType.replace('_', ' ').toUpperCase()}${order.tableNumber ? ` | TABLE ${order.tableNumber}` : ''}`,
    `Guest: @${order.customerUsername || order.customerName}`,
    '--------------------------------',
  ];

  for (const item of order.items) {
    const portion = item.portion ? ` (${item.portion.toUpperCase()})` : '';
    lines.push(`${item.quantity}x ${item.name}${portion}`);
    if (item.selectedCustomisations?.length) {
      lines.push(`   ${item.selectedCustomisations.map((c) => c.optionLabel).join(', ')}`);
    }
    if (item.specialInstructions) {
      lines.push(`   Note: ${item.specialInstructions}`);
    }
  }

  if (order.specialInstructions) {
    lines.push('--------------------------------');
    lines.push(`Order Note: ${order.specialInstructions}`);
  }
  lines.push('================================');
  lines.push('\n\n\n');

  const init = new Uint8Array([0x1b, 0x40]); // ESC @ initialize
  const body = encoder.encode(lines.join('\n'));
  const cut = new Uint8Array([0x1d, 0x56, 0x41, 0x03]); // GS V partial cut

  const full = new Uint8Array(init.length + body.length + cut.length);
  full.set(init, 0);
  full.set(body, init.length);
  full.set(cut, init.length + body.length);
  return full;
}

export async function printKotSmart(
  order: Order,
  cafe: Cafe,
  configuredMode: PrinterMode = 'none'
): Promise<'bluetooth' | 'usb' | 'pdf'> {
  const bytes = encodeEscPosKot(order, cafe);

  if (configuredMode !== 'none' && btDevice?.gatt?.connected && btCharacteristic) {
    // BLE writes must be chunked (~100 bytes) for universal thermal printer compatibility
    const chunkSize = 100;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      const slice = bytes.slice(i, i + chunkSize);
      if (btCharacteristic.properties?.writeWithoutResponse && btCharacteristic.writeValueWithoutResponse) {
        await btCharacteristic.writeValueWithoutResponse(slice);
      } else {
        await btCharacteristic.writeValue(slice);
      }
    }
    return 'bluetooth';
  }

  if (configuredMode !== 'none' && usbDevice?.opened && usbEndpointNumber !== null) {
    await usbDevice.transferOut(usbEndpointNumber, new Uint8Array(bytes));
    return 'usb';
  }

  // Fallback: instant 58mm thermal PDF preview/print dialog
  printThermalKot(order, cafe);
  return 'pdf';
}

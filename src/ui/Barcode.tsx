import JsBarcode from 'jsbarcode';
import QRCode from 'qrcode';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { CardCode } from '../types';

const FORMATS: Record<string, string> = {
  ean13: 'EAN13',
  ean8: 'EAN8',
  code128: 'CODE128',
  code39: 'CODE39',
  itf: 'ITF'
};

const HEIGHTS: Record<string, number> = {
  ean13: 76,
  ean8: 72,
  code128: 86,
  code39: 96,
  itf: 86
};

export function Barcode({ code }: { code: CardCode }) {
  if (code.sym === 'qr') return <QrBarcode value={code.value} />;
  return <LinearBarcode code={code} />;
}

function LinearBarcode({ code }: { code: CardCode }) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [error, setError] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    setReady(false);
    try {
      svg.innerHTML = '';
      JsBarcode(svg, code.sym === 'code39' ? code.value.toUpperCase() : code.value, {
        format: FORMATS[code.sym] ?? 'CODE128',
        width: 2,
        height: HEIGHTS[code.sym] ?? 84,
        displayValue: false,
        margin: 0,
        background: '#ffffff',
        lineColor: '#000000'
      });
      setError(false);
      setReady(true);
    } catch (e) {
      console.warn('Не удалось построить штрих-код', e);
      svg.innerHTML = '';
      setError(true);
      setReady(false);
    }
  }, [code.sym, code.value]);

  return (
    <div class="barcode barcode-linear">
      <svg
        ref={svgRef}
        class="barcode-svg"
        style={{ display: error ? 'none' : 'block', visibility: ready ? 'visible' : 'hidden' }}
        role="img"
        aria-label={`Штрих-код ${code.value}`}
      />
      {error && (
        <div class="barcode-error" role="alert">
          <strong>Код не отображается</strong>
          <span>Проверьте номер и формат кода в настройках карты.</span>
        </div>
      )}
    </div>
  );
}

function QrBarcode({ value }: { value: string }) {
  const [svg, setSvg] = useState('');
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setError(false);
    QRCode.toString(value, {
      type: 'svg',
      margin: 2,
      errorCorrectionLevel: 'M',
      width: 512,
      color: { dark: '#000000', light: '#ffffff' }
    })
      .then((out) => {
        if (!cancelled) setSvg(out);
      })
      .catch((e) => {
        console.warn('Не удалось построить QR-код', e);
        if (!cancelled) {
          setSvg('');
          setError(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [value]);

  if (error) {
    return (
      <div class="barcode barcode-error" role="alert">
        <strong>Код не отображается</strong>
        <span>Проверьте значение QR-кода в настройках карты.</span>
      </div>
    );
  }
  if (!svg) {
    return <div class="barcode qr-code qr-skeleton" aria-hidden="true" />;
  }
  return (
    <div
      class="barcode qr-code"
      role="img"
      aria-label="QR-код карты"
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}

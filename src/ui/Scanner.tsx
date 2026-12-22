import { useEffect, useRef, useState } from 'preact/hooks';
import type { ScanResult } from '../types';
import { drawVideoFrame, scanCanvas } from '../lib/scan';
import { Icon } from './Icon';

interface ScannerProps {
  onResult: (result: ScanResult) => void;
  onCancel: () => void;
  onManual: () => void;
}

function mapCameraError(e: unknown): string {
  const name = e instanceof DOMException ? e.name : '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
    return 'Нет доступа к камере. Разрешите его в настройках браузера или введите номер вручную.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') {
    return 'Камера не найдена. Введите номер карты вручную.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Камера уже используется другим приложением. Закройте его и попробуйте снова.';
  }
  return 'Не удалось открыть камеру. Проверьте, что страница открыта по HTTPS, или введите номер вручную.';
}

export function Scanner({ onResult, onCancel, onManual }: ScannerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [starting, setStarting] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const resultRef = useRef(onResult);
  resultRef.current = onResult;

  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | null = null;
    let raf = 0;
    let last = 0;
    let busy = false;

    const cleanupStream = () => {
      if (stream) {
        for (const track of stream.getTracks()) track.stop();
        stream = null;
      }
    };

    const start = async () => {
      setStarting(true);
      setError(null);
      setNotice(null);
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new DOMException('unsupported', 'NotSupportedError');
        }
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1920 },
            height: { ideal: 1080 }
          },
          audio: false
        });
        if (stopped) {
          cleanupStream();
          return;
        }
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();
        setStarting(false);

        const tick = async (time: number) => {
          if (stopped) return;
          if (!busy && time - last > 200 && video.readyState >= 2 && video.videoWidth > 0) {
            busy = true;
            last = time;
            const frame = drawVideoFrame(video, 1600);
            if (frame) {
              const outcome = await scanCanvas(frame);
              if (!stopped) {
                if (outcome.status === 'ok') {
                  stopped = true;
                  cleanupStream();
                  resultRef.current(outcome.result);
                  return;
                }
                if (outcome.status === 'unsupported') {
                  setNotice(`Формат ${outcome.format} пока не поддерживается. Введите номер вручную.`);
                }
              }
            }
            busy = false;
          }
          if (!stopped) raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      } catch (e) {
        if (stopped) return;
        setStarting(false);
        setError(mapCameraError(e));
      }
    };

    void start();
    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      cleanupStream();
    };
  }, [attempt]);

  return (
    <div class="scanner">
      {error ? (
        <div class="scanner-error">
          <div class="scanner-error-icon" aria-hidden="true">
            <Icon name="camera" size={26} />
          </div>
          <p>{error}</p>
          <div class="scanner-actions">
            <button type="button" class="btn btn-secondary" onClick={() => setAttempt((n) => n + 1)}>
              Попробовать снова
            </button>
            <button type="button" class="btn btn-primary" onClick={onManual}>
              <Icon name="keyboard" size={18} />
              Ввести номер
            </button>
          </div>
        </div>
      ) : (
        <div class="scanner-view">
          <video ref={videoRef} class="scanner-video" muted playsInline autoPlay />
          <div class="scanner-frame" aria-hidden="true" />
          {starting && <div class="scanner-loading">Включаем камеру…</div>}
        </div>
      )}

      {!error && (
        <>
          <p class="scanner-hint">Наведите камеру на штрих-код или QR-код карты</p>
          {notice && <p class="scanner-notice">{notice}</p>}
          <div class="scanner-actions">
            <button type="button" class="btn btn-secondary" onClick={onManual}>
              <Icon name="keyboard" size={18} />
              Ввести номер
            </button>
            <button type="button" class="btn btn-secondary" onClick={onCancel}>
              Назад
            </button>
          </div>
        </>
      )}
    </div>
  );
}

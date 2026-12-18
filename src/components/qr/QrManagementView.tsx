import React, { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import QRCode from 'qrcode';
import {
  Camera,
  CameraOff,
  ClipboardCheck,
  Download,
  QrCode,
  RefreshCw,
  Search,
  Upload,
} from 'lucide-react';
import type { InventoryItem, SystemState } from '../../types/rescuesync.ts';
import {
  calculateExpiryInfo,
  calculateStockStatus,
  calculateUsableQuantity,
} from '../../utils/inventoryLogic.ts';
import {
  expiryStatusToTone,
  SectionHeader,
  StatusLabel,
  stockStatusToTone,
} from '../ui/SharedUI.tsx';

function extractInventoryId(rawCode: string): string {
  const cleaned = rawCode.trim();
  if (cleaned.toUpperCase().startsWith('RESCUESYNC:INV:')) {
    return cleaned.slice('RESCUESYNC:INV:'.length).trim().toUpperCase();
  }
  return cleaned.toUpperCase();
}

export function QrManagementView({
  state,
  selectedItemId,
  onSelectItemId,
  onVerifyItem,
  onRequestReplenish,
}: {
  state: SystemState;
  selectedItemId: string | null;
  onSelectItemId: (id: string | null) => void;
  onVerifyItem: (item: InventoryItem) => void;
  onRequestReplenish: (item: InventoryItem) => void;
}) {
  const [manualQuery, setManualQuery] = useState(selectedItemId || state.inventory[0]?.id || '');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [cameraActive, setCameraActive] = useState(false);
  const [scannerMessage, setScannerMessage] = useState<string | null>(null);
  const [scannerError, setScannerError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  const activeItem =
    state.inventory.find((i) => i.id === selectedItemId) || state.inventory[0] || null;

  useEffect(() => {
    if (!activeItem) {
      setQrDataUrl('');
      return;
    }
    const payload = `RESCUESYNC:INV:${activeItem.id}`;
    QRCode.toDataURL(payload, {
      width: 240,
      margin: 2,
      color: { dark: '#0B1F3A', light: '#FFFFFF' },
    })
      .then((url) => setQrDataUrl(url))
      .catch(() => setQrDataUrl(''));
  }, [activeItem?.id]);

  function stopCamera() {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }

  useEffect(() => {
    return () => stopCamera();
  }, []);

  function resolveDecodedValue(raw: string) {
    const idOrBatch = extractInventoryId(raw);
    const match = state.inventory.find(
      (i) => i.id.toUpperCase() === idOrBatch || i.batchNumber.toUpperCase() === idOrBatch
    );
    if (match) {
      onSelectItemId(match.id);
      setManualQuery(match.id);
      setScannerError(null);
      setScannerMessage(`Matched ${match.id} (${match.name} · ${match.ambulanceId}).`);
      stopCamera();
    } else {
      setScannerError(`No inventory record matched code "${raw}".`);
    }
  }

  async function startCameraScanner() {
    setScannerError(null);
    setScannerMessage(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setScannerError(
        'Camera API is unavailable in this browser or context. Use Manual ID Lookup or upload a QR image below.'
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
          scanFrameLoop();
        }
      }, 100);
    } catch {
      setScannerError(
        'Camera permission denied or no camera device detected. Use Manual ID Lookup or upload a downloaded QR PNG to test scanning.'
      );
    }
  }

  function scanFrameLoop() {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !streamRef.current) return;

    if (video.readyState === video.HAVE_ENOUGH_DATA) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const decoded = jsQR(imageData.data, imageData.width, imageData.height);
        if (decoded?.data) {
          resolveDecodedValue(decoded.data);
          return;
        }
      }
    }
    rafRef.current = requestAnimationFrame(scanFrameLoop);
  }

  function handleQrImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setScannerError(null);
    setScannerMessage(null);

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const decoded = jsQR(imageData.data, imageData.width, imageData.height);
        if (decoded?.data) {
          resolveDecodedValue(decoded.data);
        } else {
          setScannerError('Could not detect a valid RESCUESYNC QR code in that image.');
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  }

  function handleManualLookup(e: React.FormEvent) {
    e.preventDefault();
    if (!manualQuery.trim()) return;
    resolveDecodedValue(manualQuery);
  }

  const exp = activeItem ? calculateExpiryInfo(activeItem.expiryDate) : null;
  const stock = activeItem ? calculateStockStatus(activeItem) : null;

  return (
    <div className="space-y-6">
      <SectionHeader
        title="QR Code Identification & Scanner"
        subtitle="Generate downloadable QR labels for every medicine batch, scan via device camera or QR image, or look up by ID."
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Scanner + Lookup */}
        <div className="lg:col-span-6 rounded-lg border border-slate-200 bg-white p-5 space-y-5">
          <div>
            <h2 className="text-base font-bold text-slate-900">Scan or Look Up Supply Record</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Supports live camera scanning, uploaded QR PNG decoding, and instant manual ID lookup
            </p>
          </div>

          <form onSubmit={handleManualLookup} className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={manualQuery}
                onChange={(e) => setManualQuery(e.target.value)}
                placeholder="Enter Item ID (e.g. INV-1001) or Batch Number"
                className="w-full rounded-md border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm font-mono-tabular"
              />
            </div>
            <button
              type="submit"
              className="rounded-md bg-[#0B1F3A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap"
            >
              Look Up ID
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-3">
            {!cameraActive ? (
              <button
                type="button"
                onClick={startCameraScanner}
                className="inline-flex items-center gap-2 rounded-md bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800"
              >
                <Camera className="h-4 w-4" />
                <span>Start Camera Scanner</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={stopCamera}
                className="inline-flex items-center gap-2 rounded-md bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-700"
              >
                <CameraOff className="h-4 w-4" />
                <span>Stop Camera</span>
              </button>
            )}

            <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
              <Upload className="h-4 w-4" />
              <span>Scan QR Image File</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleQrImageUpload}
                className="hidden"
              />
            </label>
          </div>

          {scannerMessage ? (
            <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800">
              {scannerMessage}
            </div>
          ) : null}

          {scannerError ? (
            <div className="rounded-md border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
              {scannerError}
            </div>
          ) : null}

          {cameraActive ? (
            <div className="overflow-hidden rounded-md border border-slate-200 bg-slate-900">
              <video ref={videoRef} playsInline muted className="w-full max-h-64 object-cover" />
            </div>
          ) : null}

          <canvas ref={canvasRef} className="hidden" />

          {/* Quick Select List */}
          <div className="border-t border-slate-100 pt-4">
            <label className="block text-xs font-semibold text-slate-700 mb-2">
              Quick-Select Inventory Item to Generate QR Label
            </label>
            <select
              value={activeItem?.id || ''}
              onChange={(e) => {
                onSelectItemId(e.target.value);
                setManualQuery(e.target.value);
              }}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              {state.inventory.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.id} · {item.name} ({item.ambulanceId})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Right: Active QR Code & Decoded Record */}
        <div className="lg:col-span-6 rounded-lg border border-slate-200 bg-white p-5">
          {activeItem && exp && stock ? (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
                <div>
                  <div className="font-mono-tabular text-xs font-semibold text-teal-800">
                    {activeItem.id} · {activeItem.ambulanceId}
                  </div>
                  <h2 className="mt-0.5 text-lg font-bold text-slate-900">{activeItem.name}</h2>
                  <p className="text-xs text-slate-500">
                    {activeItem.genericName} · Batch {activeItem.batchNumber}
                  </p>
                </div>
                <StatusLabel tone={stockStatusToTone(stock)} label={stock} />
              </div>

              <div className="flex flex-col sm:flex-row items-center gap-6">
                <div className="rounded-lg border border-slate-200 bg-white p-3 shrink-0 text-center">
                  {qrDataUrl ? (
                    <img
                      src={qrDataUrl}
                      alt={`QR code for ${activeItem.id}`}
                      className="h-44 w-44 object-contain"
                    />
                  ) : (
                    <div className="h-44 w-44 flex items-center justify-center text-slate-400">
                      <QrCode className="h-12 w-12" />
                    </div>
                  )}
                  <div className="mt-1 font-mono-tabular text-[11px] font-semibold text-slate-700">
                    RESCUESYNC:INV:{activeItem.id}
                  </div>
                </div>

                <div className="flex-1 space-y-2.5 text-xs w-full">
                  <div className="flex justify-between border-b border-slate-100 pb-1.5">
                    <span className="text-slate-500">Category</span>
                    <span className="font-medium text-slate-900">{activeItem.category}</span>
                  </div>
                  <div className="flex justify-between border-b border-slate-100 pb-1.5">
                    <span className="text-slate-500">Storage Compartment</span>
                    <span className="font-medium text-slate-900">{activeItem.storageLocation}</span>
                  </div>
                  <div className="flex justify-between border-b border-slate-100 pb-1.5">
                    <span className="text-slate-500">Usable / Min Threshold</span>
                    <span className="font-mono-tabular font-semibold text-slate-900">
                      {calculateUsableQuantity(activeItem)} / {activeItem.minStockLevel}{' '}
                      {activeItem.unit}
                    </span>
                  </div>
                  <div className="flex justify-between border-b border-slate-100 pb-1.5">
                    <span className="text-slate-500">Expiry Date</span>
                    <StatusLabel
                      tone={expiryStatusToTone(exp.status)}
                      label={`${activeItem.expiryDate} (${exp.status})`}
                    />
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Supplier</span>
                    <span className="font-medium text-slate-900">{activeItem.supplier}</span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 border-t border-slate-100 pt-4">
                {qrDataUrl ? (
                  <a
                    href={qrDataUrl}
                    download={`RESCUESYNC-${activeItem.id}.png`}
                    className="inline-flex items-center gap-2 rounded-md bg-[#0B1F3A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Download QR PNG</span>
                  </a>
                ) : null}
                <button
                  type="button"
                  onClick={() => onVerifyItem(activeItem)}
                  className="inline-flex items-center gap-2 rounded-md bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800"
                >
                  <ClipboardCheck className="h-3.5 w-3.5" />
                  <span>Verify Item Now</span>
                </button>
                <button
                  type="button"
                  onClick={() => onRequestReplenish(activeItem)}
                  className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Request Replenishment</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="py-12 text-center text-sm text-slate-500">
              No inventory items available.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ImageOff, Lock, ExternalLink, X } from "lucide-react";
import type { Dict, Locale } from "@/lib/i18n";
import { PointMap } from "./PointMap";

interface Exif { Make?: string; Model?: string; LensModel?: string; DateTimeOriginal?: Date; Software?: string; latitude?: number; longitude?: number;
  ExifImageWidth?: number; ExifImageHeight?: number; [k: string]: unknown }

/** Error level analysis: re-save as JPEG and amplify the difference; edited regions recompress differently */
async function ela(img: HTMLImageElement, canvas: HTMLCanvasElement) {
  const w = Math.min(img.naturalWidth, 1600), h = Math.round(img.naturalHeight * (w / img.naturalWidth));
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(img, 0, 0, w, h);
  const orig = ctx.getImageData(0, 0, w, h);
  const blob: Blob = await new Promise((r) => canvas.toBlob((b) => r(b!), "image/jpeg", 0.9));
  const re = await createImageBitmap(blob);
  ctx.drawImage(re, 0, 0);
  const again = ctx.getImageData(0, 0, w, h);
  for (let i = 0; i < orig.data.length; i += 4)
    for (let c = 0; c < 3; c++) again.data[i + c] = Math.min(255, Math.abs(orig.data[i + c] - again.data[i + c]) * 15);
  ctx.putImageData(again, 0, 0);
}

export function PhotoAnalyzer({ file, t, locale, onClose }: { file: File; t: Dict; locale: Locale; onClose: () => void }) {
  const p = t.photo;
  const [url, setUrl] = useState<string | null>(null);
  const [exif, setExif] = useState<Exif | null | undefined>(undefined);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    // URL created and revoked in the same effect, so a re-run never sees a revoked URL
    const u = URL.createObjectURL(file);
    setUrl(u);
    import("exifr").then((m) => m.default.parse(file, { gps: true, tiff: true, exif: true }).catch(() => null)).then((d) => setExif(d ?? null));
    const img = new Image();
    img.onload = () => canvas.current && ela(img, canvas.current);
    img.src = u;
    return () => URL.revokeObjectURL(u);
  }, [file]);

  const facts: [string, string][] = exif ? ([
    [p.camera, [exif.Make, exif.Model].filter(Boolean).join(" ")], [p.lens, exif.LensModel ?? ""],
    [p.taken, exif.DateTimeOriginal ? new Date(exif.DateTimeOriginal).toISOString().replace("T", " ").slice(0, 19) : ""],
    [p.software, exif.Software ?? ""], [p.size, exif.ExifImageWidth ? `${exif.ExifImageWidth}×${exif.ExifImageHeight}` : ""],
  ] as [string, string][]).filter(([, v]) => v) : [];
  const gps = exif?.latitude != null && exif?.longitude != null ? { lat: exif.latitude, lon: exif.longitude as number } : null;
  const engines = [["Google Lens", "https://lens.google.com/"], ["Yandex", "https://yandex.com/images/"], ["Bing", "https://www.bing.com/visualsearch"], ["TinEye", "https://tineye.com/"]];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2 text-sm text-muted">
        <Lock size={14} /> {p.private}
        <button onClick={onClose} className="ms-auto inline-flex items-center gap-1 hover:text-text"><X size={14} /> {p.close}</button>
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        <article className="card flex flex-col gap-3 p-4">
          <h3 className="font-semibold">{p.exif}</h3>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {url && <img src={url} alt="" className="max-h-64 w-full rounded-lg object-contain bg-surface-2" />}
          {exif === undefined ? null : facts.length === 0 && !gps ? (
            <p className="flex items-start gap-2 text-sm text-muted"><ImageOff size={16} className="mt-0.5 shrink-0" /> {p.noExif}</p>
          ) : (
            <dl className="grid gap-x-4 gap-y-1.5 text-sm sm:grid-cols-[minmax(0,8rem)_1fr]">
              {facts.map(([k, v]) => <div key={k} className="contents"><dt className="text-xs text-muted">{k}</dt><dd className="ltr text-[13px] font-medium tabular-nums">{v}</dd></div>)}
            </dl>
          )}
          {gps && (
            <>
              <p className="text-sm font-medium text-ok">{p.gps}: <Link className="ltr text-accent hover:underline" href={`/${locale}?q=${gps.lat.toFixed(6)},${gps.lon.toFixed(6)}&type=place`}>{gps.lat.toFixed(5)}, {gps.lon.toFixed(5)}</Link></p>
              <PointMap points={[gps]} />
            </>
          )}
        </article>
        <article className="card flex flex-col gap-3 p-4">
          <h3 className="font-semibold">{p.ela}</h3>
          <p className="text-xs text-muted">{p.elaHelp}</p>
          <canvas ref={canvas} className="max-h-80 w-full rounded-lg bg-black object-contain" />
        </article>
        <article className="card flex flex-col gap-2 p-4 lg:col-span-2">
          <h3 className="font-semibold">{p.reverse} <span className="chip ms-1">{t.inv.notHere}</span></h3>
          <p className="text-sm text-muted">{p.reverseHelp}</p>
          <div className="flex flex-wrap gap-2">
            {engines.map(([n, u]) => <a key={n} href={u} target="_blank" rel="noopener noreferrer" className="chip !py-1 hover:text-accent">{n} <ExternalLink size={10} /></a>)}
          </div>
        </article>
      </div>
    </div>
  );
}

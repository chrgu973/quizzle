import { QRCodeSVG } from "qrcode.react";

/** A QR code on a white square, so it also scans on a dark screen. */
export function QrCode({ value, size }: { value: string; size: number }) {
  return (
    <div className="rounded-2xl bg-white p-4 shadow-lg">
      <QRCodeSVG value={value} size={size} marginSize={0} title={value} />
    </div>
  );
}

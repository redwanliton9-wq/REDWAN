// Lightweight clean QR code SVG generator for sharing room URL across Android & Windows
// Uses public Google Charts / QR Server API as reliable fallback or dynamic SVG rendering

export function getQrCodeUrl(text: string, size = 220): string {
  return `https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&data=${encodeURIComponent(text)}&margin=8&color=0-0-0&bgcolor=ffffff`;
}

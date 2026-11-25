import { ImageResponse } from "next/og";

/** App icons for the manifest and browsers: /icon/192 and /icon/512 (PNG). */
export function generateImageMetadata() {
  return [192, 512].map((size) => ({
    id: String(size),
    size: { width: size, height: size },
    contentType: "image/png",
  }));
}

export default async function Icon({ id }: { id: Promise<string> }) {
  const size = Number(await id);
  return new ImageResponse(<PinIcon size={size} />, { width: size, height: size });
}

/**
 * White map pin on the app's dark background. The pin stays within the middle ~60%, so the same
 * image works as a "maskable" icon (Android crops it to a circle or squircle).
 */
export function PinIcon({ size }: { size: number }) {
  const pin = Math.round(size * 0.5);
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#18181b",
      }}
    >
      <svg width={pin} height={pin} viewBox="0 0 24 24" fill="none">
        <path d="M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12Z" fill="#ffffff" />
        <circle cx="12" cy="10" r="2.75" fill="#18181b" />
      </svg>
    </div>
  );
}

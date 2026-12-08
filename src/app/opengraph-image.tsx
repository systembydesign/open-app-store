import { ImageResponse } from "next/og";

export const alt = "Open App Store — Editorial PWA & Cross-Platform Catalog";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#f8f8f6",
          color: "#111214",
          padding: "72px 84px",
          fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, sans-serif",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "16px",
            fontSize: "24px",
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            color: "#5b5e66",
          }}
        >
          <div
            style={{
              width: "14px",
              height: "14px",
              borderRadius: "9999px",
              backgroundColor: "#111214",
            }}
          />
          <span>Open App Store</span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
          <div
            style={{
              fontSize: "68px",
              lineHeight: 1.06,
              fontWeight: 500,
              letterSpacing: "-0.03em",
              maxWidth: "960px",
            }}
          >
            Software for all platforms for every one.
          </div>
          <div
            style={{
              fontSize: "28px",
              lineHeight: 1.4,
              color: "#4a4d55",
              maxWidth: "880px",
            }}
          >
            An open-source editorial app store cataloging Progressive Web Apps
            and cross-platform tools with direct official links.
          </div>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            borderTop: "1px solid #d9dad6",
            paddingTop: "28px",
            fontSize: "22px",
            color: "#5b5e66",
          }}
        >
          <span>PWAs · macOS · Windows · Linux · iOS · Android</span>
          <span>open-app-store.web.app</span>
        </div>
      </div>
    ),
    {
      ...size,
    },
  );
}

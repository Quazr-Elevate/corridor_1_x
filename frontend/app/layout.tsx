import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./type.css";
import "./shape.css";
import "./colors.css";
import "./globals.css";
import "./materials.css";
import "./controls.css";
import "./frame.css";
import { BrowserAppearance } from "@/components/providers/BrowserAppearance";
import { ServiceWorkerRegister } from "@/components/pwa/ServiceWorkerRegister";
import { MotionProvider } from "@/components/providers/MotionProvider";
import { SignInTransition } from "@/components/auth/SignInTransition";

// Fragment Mono — codes, labels, IDs. Switzer (the sans) is served by
// Fontshare, which next/font can't self-host, so it's linked in <head>.
const mono = localFont({
  src: "../public/fonts/fragment-mono.woff2",
  weight: "400",
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Corridor One X — Trade direct. Settle certain.",
  description:
    "Verified commodity trade between India and the Gulf. Browse listings, request quotes and track shipments from contract to delivery.",
  applicationName: "Corridor One X",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    title: "Corridor One X",
    statusBarStyle: "default",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
    shortcut: ["/icons/icon-192.png"],
  },
  formatDetection: {
    telephone: false,
    email: false,
    address: false,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  viewportFit: "cover",
  colorScheme: "light dark",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={mono.variable}>
      <head>
        {/* Inside the component interactor, pages read its sample data. This runs before any page code. */}
        {process.env.COMPONENT_INTERACTOR && (
          <script
            dangerouslySetInnerHTML={{
              __html: `if(window!==parent&&name==="component-interactor"){const send=window.fetch.bind(window);window.fetch=(a,b)=>parent.interactorFetch?parent.interactorFetch(a,b,send):send(a,b)}`,
            }}
          />
        )}
        <link rel="preconnect" href="https://api.fontshare.com" />
        <link rel="preconnect" href="https://cdn.fontshare.com" crossOrigin="" />
        <link
          rel="stylesheet"
          href="https://api.fontshare.com/v2/css?f[]=switzer@400,500,600,700&display=swap"
        />
      </head>
      <body>
        <BrowserAppearance />
        <MotionProvider>
          <SignInTransition>{children}</SignInTransition>
        </MotionProvider>
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}

"use client";

import dynamic from "next/dynamic";

// The app is a live, personal tool (clock, voice, websockets), so it renders
// in the browser only; nothing useful comes from prerendering it.
const NextorisApp = dynamic(() => import("./NextorisApp"), { ssr: false });

export default function ClientApp() {
  return <NextorisApp />;
}

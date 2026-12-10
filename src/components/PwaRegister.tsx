"use client";
import { useEffect, useState } from "react";

interface InstallEvent extends Event { prompt: () => Promise<void> }

export default function PwaRegister() {
  const [evt, setEvt] = useState<InstallEvent | null>(null);
  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
    const h = (e: Event) => { e.preventDefault(); setEvt(e as InstallEvent); };
    window.addEventListener("beforeinstallprompt", h);
    return () => window.removeEventListener("beforeinstallprompt", h);
  }, []);
  if (!evt) return null;
  return <button className="sec" style={{ padding: "5px 12px" }} onClick={() => { evt.prompt(); setEvt(null); }}>Install app</button>;
}

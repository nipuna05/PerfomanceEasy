"use client";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

/** Sends visitors without an organization to the code page; renders the page once an organization is open. */
export default function OrgGate({ children }: { children: ReactNode }) {
  const path = usePathname();
  const [ok, setOk] = useState(path === "/org");
  useEffect(() => {
    if (path === "/org") return setOk(true);
    fetch("/api/org").then((r) => (r.ok ? setOk(true) : (location.href = "/org")));
  }, [path]);
  return ok ? <>{children}</> : <p className="muted">Checking organization ...</p>;
}

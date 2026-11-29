"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Brain,
  Cable,
  FileText,
  Landmark,
  LayoutDashboard,
  ScanLine,
  ScanSearch,
  Settings,
} from "lucide-react";
import { cn } from "@/lib/utils";

const nav = [
  { href: "/", label: "Översikt", icon: LayoutDashboard },
  { href: "/documents", label: "Dokument", icon: FileText },
  { href: "/review", label: "Granskning", icon: ScanSearch },
  { href: "/scan", label: "Skanna kvitton", icon: ScanLine },
  { href: "/sources", label: "Källor", icon: Cable },
  { href: "/connectors", label: "Bokföring", icon: Landmark },
  { href: "/knowledge", label: "Inlärning", icon: Brain },
  { href: "/settings", label: "Inställningar", icon: Settings },
];

export function AppNav() {
  const pathname = usePathname();
  return (
    <nav className="flex flex-col gap-1 p-3">
      {nav.map((item) => {
        const active =
          item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            className={cn(
              "flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors",
              active
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:bg-accent hover:text-foreground",
            )}
          >
            <Icon className="size-4 shrink-0" aria-hidden />
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

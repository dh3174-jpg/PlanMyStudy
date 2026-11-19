"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import ConsumerThemeMenu from "@/components/consumer-theme-menu";
import LogoutButton from "@/components/logout-button";

const navigation = [
  ["Home", "/home"],
  ["Create Plan", "/create"],
  ["Plan History", "/plans"],
  ["Favorites", "/favorites"],
] as const;

export default function ConsumerShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return <div className="consumer-shell">
    <a className="consumer-skip" href="#consumer-content">Skip to content</a>
    <header className="consumer-header">
      <Link href="/home" className="consumer-brand">PlanMyStudy</Link>
      <nav className="consumer-nav" aria-label="Student navigation">
        {navigation.map(([label, href]) => (
          <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined}>{label}</Link>
        ))}
      </nav>
      <div className="consumer-account">
        <ConsumerThemeMenu />
        <LogoutButton />
      </div>
    </header>
    <main id="consumer-content" className="consumer-content">{children}</main>
  </div>;
}

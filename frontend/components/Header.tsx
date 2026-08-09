"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import CurrencyToggle from "./CurrencyToggle";
import ThemeToggle from "./ThemeToggle";
import UserSwitcher from "./UserSwitcher";
import styles from "./Header.module.css";

function currentUserFromPath(pathname: string): string | undefined {
  const parts = pathname.split("/").filter(Boolean);
  return parts[0];
}

export default function Header() {
  const pathname = usePathname() || "/";
  const user = currentUserFromPath(pathname);

  const navItems = user
    ? [
        { href: `/${user}/dashboard`, label: "Dashboard" },
        { href: `/${user}/snapshots`, label: "Snapshots" },
        { href: `/${user}/new`, label: "Add entry" },
      ]
    : [];

  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <Link href="/" className={styles.brand}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.svg" alt="" className={styles.logo} />
          <span>Net Worth</span>
        </Link>

        {navItems.length > 0 && (
          <nav className={styles.nav}>
            {navItems.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={active ? styles.navActive : styles.navLink}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        )}

        <div className={styles.controls}>
          <UserSwitcher current={user} />
          <CurrencyToggle />
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}

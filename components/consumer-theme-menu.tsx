"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";

const themes = [
  { value: "light", label: "Light", icon: "☀" },
  { value: "system", label: "System", icon: "◐" },
  { value: "dark", label: "Dark", icon: "☾" },
] as const;

type Theme = (typeof themes)[number]["value"];
const preferenceKey = "planmystudy-theme";

function readPreference(): Theme {
  try {
    const stored = localStorage.getItem(preferenceKey);
    return themes.find(theme => theme.value === stored)?.value ?? "light";
  } catch {
    return "light";
  }
}

function subscribeToPreference(callback: () => void) {
  function onStorage(event: StorageEvent) {
    if (event.key === preferenceKey || event.key === null) callback();
  }
  window.addEventListener("storage", onStorage);
  return () => window.removeEventListener("storage", onStorage);
}

export default function ConsumerThemeMenu() {
  const savedTheme = useSyncExternalStore(subscribeToPreference, readPreference, () => "light");
  const [selection, setSelection] = useState<Theme | null>(null);
  const [open, setOpen] = useState(false);
  const theme = selection ?? savedTheme;
  const active = themes.find(option => option.value === theme) ?? themes[0];
  const menuId = useId();
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const options = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    if (!open) return;
    options.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus();

    function closeOnOutsideClick(event: PointerEvent) {
      if (event.target instanceof Node && !container.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener("pointerdown", closeOnOutsideClick);
    return () => document.removeEventListener("pointerdown", closeOnOutsideClick);
  }, [open]);

  function closeAndFocusTrigger() {
    setOpen(false);
    trigger.current?.focus();
  }

  function selectTheme(value: Theme) {
    setSelection(value);
    try { localStorage.setItem(preferenceKey, value); } catch { /* The theme still applies for this visit. */ }
    closeAndFocusTrigger();
  }

  function navigateMenu(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      closeAndFocusTrigger();
      return;
    }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;

    const items = Array.from(options.current?.querySelectorAll<HTMLButtonElement>("button") ?? []);
    if (!items.length) return;
    event.preventDefault();
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === "Home" ? 0
      : event.key === "End" ? items.length - 1
      : (current + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
    items[next].focus();
  }

  return <div className="consumer-theme" ref={container}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}>
    <button ref={trigger} className="consumer-theme-trigger" type="button" aria-haspopup="menu"
      aria-expanded={open} aria-controls={menuId} aria-label={`Color theme: ${active.label}`}
      onClick={() => setOpen(value => !value)}
      onKeyDown={event => {
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          setOpen(true);
        }
      }}>
      <span className="consumer-theme-icon" aria-hidden="true">{active.icon}</span>
      {active.label}
    </button>
    {open && <div id={menuId} className="consumer-theme-menu" role="menu" aria-label="Color theme" ref={options}
      onKeyDown={navigateMenu}>
      {themes.map(option => (
        <button key={option.value} type="button" role="menuitemradio" aria-checked={theme === option.value}
          tabIndex={-1} onClick={() => selectTheme(option.value)}>
          <span className="consumer-theme-icon" aria-hidden="true">{option.icon}</span>
          {option.label}
          {theme === option.value && <span className="consumer-theme-check" aria-hidden="true">✓</span>}
        </button>
      ))}
    </div>}
  </div>;
}

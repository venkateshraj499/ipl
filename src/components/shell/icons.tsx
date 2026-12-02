import type { ReactNode } from "react";

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {children}
    </svg>
  );
}

export const HomeIcon = () => <Icon><path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z" /></Icon>;
export const PracticeIcon = () => <Icon><path d="M14 3l7 7-10 8-5-5zM6.5 14.5L3 18l3 3 3.5-3.5" /><circle cx="18.5" cy="18.5" r="2" /></Icon>;
export const FameIcon = () => <Icon><path d="M7 4h10v6a5 5 0 01-10 0zM7 6H4c0 3 1 5 3 5M17 6h3c0 3-1 5-3 5M12 15v4M8 20h8" /></Icon>;
export const ProfileIcon = () => <Icon><circle cx="12" cy="8" r="4" /><path d="M4 21c1-5 4-7 8-7s7 2 8 7" /></Icon>;

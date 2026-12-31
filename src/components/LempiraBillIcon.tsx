import type { SVGProps } from 'react';

/**
 * Custom coin icon featuring a bold centered uppercase "L" (Honduran Lempira),
 * styled to match Lucide line icons across the interface.
 */
export function LempiraBillIcon({
  className = 'w-5 h-5',
  ...props
}: SVGProps<SVGSVGElement>) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      {...props}
    >
      <circle cx="12" cy="12" r="10.25" />
      <circle cx="12" cy="12" r="7.6" strokeWidth={1.15} opacity={0.55} />
      <path d="M9.6 7.8v8.4h5.4" strokeWidth={2.35} />
    </svg>
  );
}

export function PhantomGuardLogo({ className = "h-9 w-9" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect width="40" height="40" rx="11" fill="#1B3540" />
      <path
        d="M20 8L30 12.4V19.6C30 25.8 25.7 30.8 20 32.5C14.3 30.8 10 25.8 10 19.6V12.4L20 8Z"
        stroke="#FFFFFF"
        strokeWidth="1.9"
        strokeLinejoin="round"
      />
      <path
        d="M14.5 21.5H17.4L19.1 17.5L21.3 23.5L23.1 19.8H25.5"
        stroke="#E98B45"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

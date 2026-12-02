import * as React from "react";
import { cn } from "@/lib/utils";

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        ref={ref}
        className={cn(
          "pg-input flex h-10 w-full rounded-xl border border-[#E8ECEB] bg-[#FFFFFF] px-3.5 py-2 text-sm text-[#202426] placeholder:text-[#94A09D] focus:border-[#1B3540] focus:outline-none disabled:cursor-not-allowed disabled:opacity-50",
          className
        )}
        {...props}
      />
    );
  }
);
Input.displayName = "Input";

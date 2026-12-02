import React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide transition-colors",
  {
    variants: {
      variant: {
        high: "bg-[#E98B45]/15 text-[#9A4B12] border-[#E98B45]/40",
        medium: "bg-[#373052]/10 text-[#373052] border-[#373052]/25",
        low: "bg-[#E8ECEB] text-[#202426] border-[#D5DCDA]",
        teal: "bg-[#1B3540] text-[#FFFFFF] border-[#1B3540]",
        outline: "bg-[#FFFFFF] text-[#202426] border-[#E8ECEB]",
        promo: "bg-[#373052] text-[#FFFFFF] border-[#373052]",
      },
    },
    defaultVariants: {
      variant: "outline",
    },
  }
);

export type BadgeVariant = NonNullable<VariantProps<typeof badgeVariants>["variant"]>;

export function Badge({
  variant = "outline",
  className,
  children,
}: {
  variant?: BadgeVariant;
  className?: string;
  children: React.ReactNode;
}) {
  return <span className={cn(badgeVariants({ variant }), className)}>{children}</span>;
}

export function priorityVariant(level: string): BadgeVariant {
  if (level === "High") return "high";
  if (level === "Medium") return "medium";
  return "low";
}

import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/cn";

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap transition-colors",
  {
    variants: {
      variant: {
        neutral: "border-line bg-status-todoBg text-status-todoInk",
        gold: "border-[#E9C44C] bg-status-progressBg text-status-progressInk",
        amber: "border-[#E7C29B] bg-status-reviewBg text-status-reviewInk",
        green: "border-[#B8DCC7] bg-status-completedBg text-status-completedInk",
        danger: "border-[#E8BABA] bg-status-overdueBg text-status-overdueInk",
        forest: "border-forest bg-forest text-ivory",
        outline: "border-line bg-white text-ink",
      },
    },
    defaultVariants: {
      variant: "neutral",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

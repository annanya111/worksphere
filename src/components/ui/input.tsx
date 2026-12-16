import * as React from "react";
import { cn } from "@/lib/cn";

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, type, ...props }, ref) => (
  <input
    type={type}
    className={cn(
      "flex h-10 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm text-ink placeholder:text-ink-secondary/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-secondary focus-visible:border-forest-secondary disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-[#9E2A2B] aria-[invalid=true]:focus-visible:ring-[#9E2A2B]",
      className
    )}
    ref={ref}
    {...props}
  />
));
Input.displayName = "Input";

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea
    className={cn(
      "flex min-h-[88px] w-full rounded-lg border border-line bg-white px-3 py-2 text-sm text-ink placeholder:text-ink-secondary/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-secondary focus-visible:border-forest-secondary disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-[#9E2A2B]",
      className
    )}
    ref={ref}
    {...props}
  />
));
Textarea.displayName = "Textarea";

export const Label = React.forwardRef<
  HTMLLabelElement,
  React.LabelHTMLAttributes<HTMLLabelElement>
>(({ className, ...props }, ref) => (
  <label
    ref={ref}
    className={cn("text-sm font-medium leading-none text-ink", className)}
    {...props}
  />
));
Label.displayName = "Label";

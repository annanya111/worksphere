import { cn } from "@/lib/cn";

type LogoVariant = "default" | "light" | "dark" | "mark";

interface WorkSphereLogoProps {
  variant?: LogoVariant;
  className?: string;
  alt?: string;
}

const ASSET_MAP: Record<LogoVariant, string> = {
  default: "/branding/logo.svg",
  light: "/branding/logo-light.svg",
  dark: "/branding/logo-dark.svg",
  mark: "/branding/logomark.svg",
};

export function WorkSphereLogo({
  variant = "default",
  className,
  alt = "WorkSphere — Plan. Connect. Achieve.",
}: WorkSphereLogoProps) {
  return (
    <img
      src={ASSET_MAP[variant]}
      alt={alt}
      className={cn(
        variant === "mark" ? "size-9 shrink-0" : "h-10 w-auto shrink-0",
        className
      )}
    />
  );
}

import React from "react";
import clsx from "clsx";

type Variant = "primary" | "accent";
type Intensity = "light" | "medium" | "strong";

interface GradientBackgroundProps {
  variant?: Variant;
  intensity?: Intensity;
  className?: string;
  children?: React.ReactNode;
}

const variantMap: Record<Variant, string> = {
  primary: "from-orange-500 via-amber-500 to-black",
  accent: "from-orange-600 via-orange-500 to-black",
};

const intensityMap: Record<Intensity, string> = {
  light: "opacity-15 blur-xl",
  medium: "opacity-25 blur-2xl",
  strong: "opacity-35 blur-3xl",
};

export const GradientBackground: React.FC<GradientBackgroundProps> = ({
  variant = "primary",
  intensity = "medium",
  className,
  children,
}) => {
  return (
    <div className={clsx("relative overflow-hidden", className)}>
      <div
        className={clsx(
          "absolute inset-0 z-0 bg-gradient-to-br",
          variantMap[variant],
          intensityMap[intensity]
        )}
      />
      <div className="relative z-10">{children}</div>
    </div>
  );
};

import React from "react";
import { AlertCircle, AlertTriangle, CheckCircle2, Info } from "lucide-react";

export type AlertVariant = "info" | "success" | "warning" | "danger";

export interface AlertProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: AlertVariant;
  title?: string;
}

const ALERT_STYLES: Record<
  AlertVariant,
  { box: string; iconColor: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  info: {
    box: "bg-sky-50 border-sky-200 text-sky-900",
    iconColor: "text-sky-600",
    Icon: Info,
  },
  success: {
    box: "bg-emerald-50 border-emerald-200 text-emerald-900",
    iconColor: "text-emerald-600",
    Icon: CheckCircle2,
  },
  warning: {
    box: "bg-amber-50 border-amber-200 text-amber-900",
    iconColor: "text-amber-600",
    Icon: AlertTriangle,
  },
  danger: {
    box: "bg-rose-50 border-rose-200 text-rose-900",
    iconColor: "text-rose-600",
    Icon: AlertCircle,
  },
};

export function Alert({
  variant = "info",
  title,
  className = "",
  children,
  ...rest
}: AlertProps) {
  const { box, iconColor, Icon } = ALERT_STYLES[variant];
  const role = variant === "danger" || variant === "warning" ? "alert" : "status";

  return (
    <div
      role={role}
      className={`flex items-start gap-2.5 rounded-2xl border px-3.5 py-3 text-xs sm:text-sm leading-relaxed ${box} ${className}`}
      {...rest}
    >
      <Icon
        className={`w-4 h-4 shrink-0 mt-0.5 ${iconColor}`}
        aria-hidden="true"
      />
      <div className="min-w-0 flex-1">
        {title && <div className="font-bold">{title}</div>}
        <div className={title ? "mt-0.5" : ""}>{children}</div>
      </div>
    </div>
  );
}

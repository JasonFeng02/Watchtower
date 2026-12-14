import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type TaskFormStep = 1 | 2 | 3;

const steps = ["基础配置", "SLA 阈值设置", "状态页面设置"];

export function TaskFormSteps({ step }: { step: TaskFormStep }) {
  return (
    <ol aria-label="任务配置步骤" className="grid grid-cols-3 gap-3">
      {steps.map((label, index) => (
        <li
          key={label}
          aria-current={index + 1 === step ? "step" : undefined}
          className={cn(
            "border-t-2 pt-2 text-xs text-muted-foreground sm:text-sm",
            index + 1 <= step && "border-primary",
            index + 1 === step && "font-semibold text-foreground",
          )}
        >
          <span className="mr-1.5 tabular-nums">{index + 1}</span>{label}
        </li>
      ))}
    </ol>
  );
}

export function TaskFormSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h3 className="border-b pb-2 text-sm font-semibold">{title}</h3>
      {children}
    </section>
  );
}

export function OneTimeStatusPageNotice() {
  return <p className="rounded-md border bg-muted/30 p-4 text-sm text-muted-foreground">
    仅定时任务可加入状态页面。单次任务的结果可在下发记录中查看。
  </p>;
}

type FooterProps = {
  step: TaskFormStep;
  onBack: () => void;
  onNext: () => void;
  onCancel: () => void;
  onSubmit: () => void;
  submitLabel: string;
  pending?: boolean;
  quickCreate?: boolean;
  disabled?: boolean;
};

export function TaskFormFooter({
  step, onBack, onNext, onCancel, onSubmit, submitLabel, pending, quickCreate, disabled,
}: FooterProps) {
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2 border-t px-5 py-4 sm:px-6">
      <Button type="button" variant="ghost" className="mr-auto" disabled={pending} onClick={onCancel}>取消</Button>
      {step > 1 && <Button type="button" variant="outline" disabled={pending} onClick={onBack}>上一步</Button>}
      {step < 3 && <Button type="button" variant={quickCreate ? "outline" : "default"} disabled={pending || disabled} onClick={onNext}>下一步</Button>}
      {(quickCreate || step === 3) && (
        <Button type="button" disabled={pending || disabled} onClick={onSubmit}>
          {pending ? "提交中…" : submitLabel}
        </Button>
      )}
    </div>
  );
}

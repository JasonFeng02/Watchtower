import { useMemo, type ComponentProps } from "react";
import ReactECharts from "echarts-for-react";
import { withLttbPerformance } from "@/lib/echarts-performance";

type ReactEChartsProps = ComponentProps<typeof ReactECharts>;

interface PerformanceEChartsProps extends ReactEChartsProps {
  lttbThreshold?: number;
  disableLineSampling?: boolean;
}

export function PerformanceECharts({
  option,
  lttbThreshold,
  disableLineSampling,
  ...rest
}: PerformanceEChartsProps) {
  const optimizedOption = useMemo(
    () => withLttbPerformance(option, { lttbThreshold, disableLineSampling }),
    [option, lttbThreshold, disableLineSampling],
  );

  return <ReactECharts {...rest} option={optimizedOption as any} />;
}

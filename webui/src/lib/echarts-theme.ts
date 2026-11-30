export function cssVar(name: string) {
  if (typeof window === "undefined") return "";
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

export function chartTheme() {
  return {
    foreground: cssVar("--foreground"),
    mutedForeground: cssVar("--muted-foreground"),
    border: cssVar("--border"),
    popover: cssVar("--popover"),
    popoverForeground: cssVar("--popover-foreground"),
    primary: cssVar("--primary"),
    destructive: cssVar("--destructive"),
    chart1: cssVar("--chart-1"),
    chart2: cssVar("--chart-2"),
    chart3: cssVar("--chart-3"),
    chart4: cssVar("--chart-4"),
    chart5: cssVar("--chart-5"),
  };
}

export function baseChartOption() {
  const theme = chartTheme();
  return {
    backgroundColor: "transparent",
    color: [
      theme.chart1,
      theme.chart2,
      theme.chart3,
      theme.chart4,
      theme.chart5,
      theme.primary,
    ],
    textStyle: { color: theme.foreground },
    tooltip: {
      backgroundColor: theme.popover,
      borderColor: theme.border,
      textStyle: { color: theme.popoverForeground },
    },
    legend: {
      textStyle: { color: theme.mutedForeground },
    },
  };
}

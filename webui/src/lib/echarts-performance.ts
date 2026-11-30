export interface LttbPerformanceConfig {
  lttbThreshold: number;
  progressive: number;
  progressiveThreshold: number;
  largeThreshold: number;
  disableLineSampling: boolean;
}

const DEFAULT_CONFIG: LttbPerformanceConfig = {
  lttbThreshold: 600,
  progressive: 500,
  progressiveThreshold: 3000,
  largeThreshold: 2000,
  disableLineSampling: false,
};

function isRecord(value: unknown): value is Record<string, any> {
  return typeof value === "object" && value !== null;
}

function getSeriesDataLength(series: Record<string, any>): number {
  if (Array.isArray(series.data)) return series.data.length;
  return 0;
}

function optimizeSeriesForLargeData(
  series: Record<string, any>,
  config: LttbPerformanceConfig,
): Record<string, any> {
  const seriesType = typeof series.type === "string" ? series.type : "";
  const dataLength = getSeriesDataLength(series);

  if (seriesType === "line") {
    if (dataLength < config.lttbThreshold) return series;

    if (config.disableLineSampling) {
      return {
        ...series,
        showSymbol: series.showSymbol ?? false,
        animation: series.animation ?? false,
        progressive: series.progressive ?? 0,
        progressiveThreshold: series.progressiveThreshold ?? 0,
      };
    }

    return {
      ...series,
      sampling: series.sampling ?? "lttb",
      showSymbol: series.showSymbol ?? false,
      animation: series.animation ?? false,
      // Progressive chunk rendering may create visual line breaks on dense line charts.
      // Keep LTTB sampling, but disable progressive for line to preserve continuity.
      progressive: series.progressive ?? 0,
      progressiveThreshold: series.progressiveThreshold ?? 0,
    };
  }

  if (dataLength < config.lttbThreshold) return series;

  if (seriesType === "scatter") {
    return {
      ...series,
      sampling: series.sampling ?? "lttb",
      large: series.large ?? true,
      largeThreshold: series.largeThreshold ?? config.largeThreshold,
      animation: series.animation ?? false,
      progressive: series.progressive ?? config.progressive,
      progressiveThreshold:
        series.progressiveThreshold ?? config.progressiveThreshold,
    };
  }

  return series;
}

export function withLttbPerformance(
  option: unknown,
  overrides: Partial<LttbPerformanceConfig> = {},
): unknown {
  if (!isRecord(option)) return option;
  if (!("series" in option)) return option;

  const config: LttbPerformanceConfig = {
    lttbThreshold: overrides.lttbThreshold ?? DEFAULT_CONFIG.lttbThreshold,
    progressive: overrides.progressive ?? DEFAULT_CONFIG.progressive,
    progressiveThreshold:
      overrides.progressiveThreshold ?? DEFAULT_CONFIG.progressiveThreshold,
    largeThreshold: overrides.largeThreshold ?? DEFAULT_CONFIG.largeThreshold,
    disableLineSampling:
      overrides.disableLineSampling ?? DEFAULT_CONFIG.disableLineSampling,
  };

  const baseOption = option as Record<string, any>;
  const rawSeries = baseOption.series;
  const seriesList = Array.isArray(rawSeries)
    ? rawSeries
    : rawSeries !== undefined
      ? [rawSeries]
      : [];

  const optimizedSeries = seriesList.map((series) => {
    if (!isRecord(series)) return series;
    return optimizeSeriesForLargeData(series, config);
  });

  const hasOptimizedSeries = optimizedSeries.some(
    (series, idx) => series !== seriesList[idx],
  );

  if (!hasOptimizedSeries) return option;

  return {
    ...baseOption,
    animationThreshold:
      baseOption.animationThreshold ?? config.progressiveThreshold,
    progressiveThreshold:
      baseOption.progressiveThreshold ?? config.progressiveThreshold,
    hoverLayerThreshold:
      baseOption.hoverLayerThreshold ?? config.progressiveThreshold,
    series: Array.isArray(rawSeries) ? optimizedSeries : optimizedSeries[0],
  };
}

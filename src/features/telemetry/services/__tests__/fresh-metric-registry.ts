// services, features, and other libraries
import { Layer, Metric } from "effect";

// Fresh metric registry per layer build, so tests running the real tracker stay isolated from the process-global default
export const freshMetricRegistry = Layer.sync(Metric.MetricRegistry, () => new Map());

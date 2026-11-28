interface BookingSample {
  totalMs: number;
  contextMs: number;
  poolWaitMs: number;
  lockWaitMs: number;
  txFindMs: number;
  txCreateMs: number;
  notificationMs: number;
}

class BookingMetricsCollector {
  private samples: BookingSample[] = [];

  record(sample: BookingSample) {
    this.samples.push(sample);
    if (this.samples.length > 2000) {
      this.samples.shift();
    }
  }

  clear() {
    this.samples = [];
  }

  getStats() {
    if (this.samples.length === 0) return null;

    const quantile = (arr: number[], q: number) => {
      if (arr.length === 0) return 0;
      const sorted = [...arr].sort((a, b) => a - b);
      const pos = (sorted.length - 1) * q;
      const base = Math.floor(pos);
      const rest = pos - base;
      if (sorted[base + 1] !== undefined) {
        return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
      }
      return sorted[base];
    };

    const extract = (key: keyof BookingSample) => {
      const vals = this.samples.map((s) => s[key]);
      const avg = vals.reduce((a, b) => a + b, 0) / (vals.length || 1);
      return {
        avg: Number(avg.toFixed(1)),
        p50: Number(quantile(vals, 0.5).toFixed(1)),
        p95: Number(quantile(vals, 0.95).toFixed(1)),
        p99: Number(quantile(vals, 0.99).toFixed(1)),
      };
    };

    return {
      sampleCount: this.samples.length,
      totalDurationMs: extract("totalMs"),
      contextPreparationMs: extract("contextMs"),
      connectionPoolWaitMs: extract("poolWaitMs"),
      databaseLockWaitMs: extract("lockWaitMs"),
      txFindUniqueMs: extract("txFindMs"),
      txCreateMs: extract("txCreateMs"),
      notificationMs: extract("notificationMs"),
    };
  }
}

export const bookingMetrics = new BookingMetricsCollector();

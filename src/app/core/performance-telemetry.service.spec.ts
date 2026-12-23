import { describe, expect, it } from 'vitest';

import { sanitizePerformanceMetric } from './performance-telemetry.service';

describe('performance telemetry privacy boundary', () => {
  it('emits only the closed aggregate metric shape', () => {
    expect(sanitizePerformanceMetric({
      metric: 'EDITOR_SNAPSHOT', context: 'EDITOR', durationMs: 12.7, numericValue: 450,
    }, 'ANDROID')).toEqual({
      metric: 'EDITOR_SNAPSHOT', context: 'EDITOR', platform: 'ANDROID',
      durationMs: 13, numericValue: 450,
    });
  });

  it('bounds non-finite and excessive numeric values', () => {
    const metric = sanitizePerformanceMetric({
      metric: 'IMAGE_OPTIMIZATION', context: 'MEDIA', durationMs: Number.NaN,
      numericValue: Number.MAX_SAFE_INTEGER,
    }, 'WEB');
    expect(metric.durationMs).toBeNull();
    expect(metric.numericValue).toBe(1_099_511_627_776);
    expect(Object.keys(metric).sort()).toEqual([
      'context', 'durationMs', 'metric', 'numericValue', 'platform',
    ]);
  });

  it('accepts the Story Compiler aggregate stages without widening the payload', () => {
    expect(sanitizePerformanceMetric({
      metric: 'STORY_COMPILER_RENDER',
      context: 'CONTINUITY',
      durationMs: 18.4,
      numericValue: 7,
    }, 'ANDROID')).toEqual({
      metric: 'STORY_COMPILER_RENDER',
      context: 'CONTINUITY',
      platform: 'ANDROID',
      durationMs: 18,
      numericValue: 7,
    });
  });

  it('accepts aggregate La Musa metrics without narrative identifiers or prose', () => {
    expect(sanitizePerformanceMetric({
      metric: 'MUSA_CONTEXT_SIZE', context: 'EDITOR', numericValue: 18_240,
    }, 'WEB')).toEqual({
      metric: 'MUSA_CONTEXT_SIZE', context: 'EDITOR', platform: 'WEB',
      durationMs: null, numericValue: 18_240,
    });
  });
});

/**
 * useProjectObservability - React hook for fetching project observability data
 *
 * Fetches execution stats, timeline events, and execution records.
 */

import { useState, useEffect } from 'react';
import { observabilityApi } from '@/api';
import type { ObservabilityProjectStats, TimelineEvent, ObservabilityExecutionRecord } from '@/api';

export interface ObservabilityData {
  stats: ObservabilityProjectStats | null;
  timelineEvents: TimelineEvent[];
  executionRecords: ObservabilityExecutionRecord[];
  isLoading: boolean;
  error: string | null;
}

export function useProjectObservability(projectId: number | string, enabled = true): ObservabilityData {
  const [data, setData] = useState<ObservabilityData>({
    stats: null,
    timelineEvents: [],
    executionRecords: [],
    isLoading: false,
    error: null,
  });

  useEffect(() => {
    if (!enabled || !projectId) {
      return;
    }

    let isMounted = true;

    async function fetchData() {
      setData((prev) => ({ ...prev, isLoading: true, error: null }));

      try {
        // Fetch all data in parallel
        const [statsRes, timelineRes, execRes] = await Promise.allSettled([
          observabilityApi.getProjectStats(Number(projectId)),
          observabilityApi.getTimelineEvents(String(projectId), 100),
          observabilityApi.getExecutionRecords(String(projectId)),
        ]);

        if (!isMounted) return;

        const newData: ObservabilityData = {
          stats: null,
          timelineEvents: [],
          executionRecords: [],
          isLoading: false,
          error: null,
        };

        // Handle stats
        if (statsRes.status === 'fulfilled') {
          newData.stats = statsRes.value;
        } else {
          console.error('Failed to fetch stats:', statsRes.reason);
        }

        // Handle timeline events
        if (timelineRes.status === 'fulfilled') {
          newData.timelineEvents = timelineRes.value.results || [];
        } else {
          console.error('Failed to fetch timeline:', timelineRes.reason);
        }

        // Handle execution records
        if (execRes.status === 'fulfilled') {
          newData.executionRecords = execRes.value;
        } else {
          console.error('Failed to fetch execution records:', execRes.reason);
        }

        setData(newData);
      } catch (err) {
        if (!isMounted) return;
        setData({
          stats: null,
          timelineEvents: [],
          executionRecords: [],
          isLoading: false,
          error: err instanceof Error ? err.message : 'Unknown error',
        });
      }
    }

    fetchData();

    return () => {
      isMounted = false;
    };
  }, [projectId, enabled]);

  return data;
}

export default useProjectObservability;

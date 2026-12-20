import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiClient, extractData } from "@/lib/api-client";

export interface AdminServiceTelemetry {
  name: string;
  status: string;
  detail: string;
}

export interface AdminHealthResponse {
  status: string;
  maintenanceMode: boolean;
  updatedAt: string;
  database: {
    status: string;
    latencyMs: number;
  };
  cache: {
    status: string;
    detail: string;
  };
  memory: {
    usedMb: number;
    totalMb: number;
    percentUsed: number;
  };
  api: {
    uptimeSeconds: number;
    status: string;
  };
  services: AdminServiceTelemetry[];
}

export interface MaintenanceResponse {
  maintenanceMode: boolean;
  updatedAt: string | null;
}

export const ADMIN_HEALTH_KEY = ["admin", "health"] as const;
export const ADMIN_CONFIG_KEY = ["admin", "config"] as const;
export const ADMIN_FAILED_JOBS_KEY = ["admin", "queues", "failed"] as const;

export interface FailedJobItem {
  id: string;
  queue: string;
  category: "sync" | "notifications" | "calculations";
  name: string;
  error: string;
  attempts: number;
  maxAttempts: number;
  failedAt: string | null;
  idempotencyKey: string;
  payloadSummary: string;
  payloadTruncated: boolean;
}

export interface FailedJobsResponse {
  queues: string[];
  total: number;
  jobs: FailedJobItem[];
}

export interface RetryFailedJobResponse {
  status: "retried" | "already_retried";
  queue: string;
  jobId: string;
  category: string;
  idempotencyKey: string;
}

export interface RemoveFailedJobResponse {
  removed: boolean;
  queue: string;
  jobId: string;
}

export function useAdminHealth(enabled = true) {
  return useQuery({
    queryKey: ADMIN_HEALTH_KEY,
    queryFn: async () => {
      const res = await apiClient.get("/admin/health");
      return extractData<AdminHealthResponse>(res);
    },
    enabled,
  });
}

export function useAdminConfig(enabled = true) {
  return useQuery({
    queryKey: ADMIN_CONFIG_KEY,
    queryFn: async () => {
      const res = await apiClient.get("/admin/config");
      return extractData<Record<string, unknown>>(res);
    },
    enabled,
  });
}

export function useToggleMaintenance() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (active: boolean) => {
      const res = await apiClient.post("/admin/maintenance", { active });
      return extractData<MaintenanceResponse>(res);
    },
    onMutate: async (active: boolean) => {
      await queryClient.cancelQueries({ queryKey: ADMIN_HEALTH_KEY });
      const previous =
        queryClient.getQueryData<AdminHealthResponse>(ADMIN_HEALTH_KEY);
      if (previous) {
        queryClient.setQueryData<AdminHealthResponse>(ADMIN_HEALTH_KEY, {
          ...previous,
          maintenanceMode: active,
        });
      }
      return { previous };
    },
    onError: (err, _active, context) => {
      if (context?.previous) {
        queryClient.setQueryData(ADMIN_HEALTH_KEY, context.previous);
      }
      toast.error(
        err instanceof Error
          ? err.message
          : "Failed to toggle maintenance mode.",
      );
    },
    onSuccess: (data) => {
      toast.success(
        data.maintenanceMode
          ? "Maintenance mode enabled."
          : "Maintenance mode disabled.",
      );
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ADMIN_HEALTH_KEY });
    },
  });
}

export function useAdminFailedJobs(queue?: string, enabled = true) {
  return useQuery({
    queryKey: [...ADMIN_FAILED_JOBS_KEY, queue || "all"],
    queryFn: async () => {
      const qs = queue ? `?queue=${encodeURIComponent(queue)}` : "";
      const res = await apiClient.get(`/admin/queues/failed${qs}`);
      return extractData<FailedJobsResponse>(res);
    },
    enabled,
    retry: false,
  });
}

export function useRetryFailedJob() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ queue, jobId }: { queue: string; jobId: string }) => {
      const res = await apiClient.post(
        `/admin/queues/${encodeURIComponent(queue)}/failed/${encodeURIComponent(jobId)}/retry`,
        {},
      );
      return extractData<RetryFailedJobResponse>(res);
    },
    onSuccess: (data) => {
      toast.success(
        data.status === "already_retried"
          ? `Job ${data.jobId} was already queued for retry.`
          : `Queued retry for job ${data.jobId}.`,
      );
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : "Failed to retry job.",
      );
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ADMIN_FAILED_JOBS_KEY });
    },
  });
}

export function useRemoveFailedJob() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ queue, jobId }: { queue: string; jobId: string }) => {
      const res = await apiClient.delete(
        `/admin/queues/${encodeURIComponent(queue)}/failed/${encodeURIComponent(jobId)}`,
      );
      return extractData<RemoveFailedJobResponse>(res);
    },
    onSuccess: (data) => {
      toast.success(`Removed failed job ${data.jobId}.`);
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : "Failed to remove job.",
      );
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ADMIN_FAILED_JOBS_KEY });
    },
  });
}

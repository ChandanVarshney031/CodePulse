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

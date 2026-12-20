import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient, extractData } from "@/lib/api-client";

export interface DiscordIntegrationStatus {
  linked: boolean;
  discordUserId?: string;
  discordUsername?: string;
  discordGlobalName?: string | null;
  discordAvatar?: string | null;
  linkedAt?: string;
}

export interface DiscordAuthorizeUrlResponse {
  authorizeUrl: string;
  state: string;
  expiresIn: number;
}

export const DISCORD_STATUS_QUERY_KEY = [
  "integrations",
  "discord",
  "status",
] as const;

export function useDiscordIntegrationStatus(enabled: boolean = true) {
  return useQuery({
    queryKey: DISCORD_STATUS_QUERY_KEY,
    queryFn: async (): Promise<DiscordIntegrationStatus> => {
      const response = await apiClient.get("/integrations/discord/status");
      return extractData<DiscordIntegrationStatus>(response);
    },
    enabled,
    retry: false,
  });
}

export function useStartDiscordOAuth() {
  return useMutation({
    mutationFn: async (): Promise<DiscordAuthorizeUrlResponse> => {
      const response = await apiClient.get("/integrations/discord/oauth/url");
      return extractData<DiscordAuthorizeUrlResponse>(response);
    },
  });
}

export function useCompleteDiscordOAuth() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: {
      code: string;
      state: string;
    }): Promise<DiscordIntegrationStatus> => {
      const response = await apiClient.post(
        "/integrations/discord/oauth/callback",
        payload,
      );
      return extractData<DiscordIntegrationStatus>(response);
    },
    onSuccess: (data) => {
      queryClient.setQueryData(DISCORD_STATUS_QUERY_KEY, data);
    },
  });
}

export function useRevokeDiscordIntegration() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (): Promise<{ linked: false; revoked: boolean }> => {
      const response = await apiClient.delete("/integrations/discord");
      return extractData<{ linked: false; revoked: boolean }>(response);
    },
    onSuccess: () => {
      queryClient.setQueryData<DiscordIntegrationStatus>(
        DISCORD_STATUS_QUERY_KEY,
        { linked: false },
      );
      void queryClient.invalidateQueries({ queryKey: DISCORD_STATUS_QUERY_KEY });
    },
  });
}

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient, extractData } from '@/lib/api-client';
import { toast } from 'sonner';

export interface BattleRecord {
  id: string;
  status: string;
  category?: string;
  opponentId?: string;
  createdAt?: string;
  [key: string]: unknown;
}

function getApiErrorMessage(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'response' in error) {
    const response = (error as { response?: { data?: { message?: unknown } } }).response;
    if (typeof response?.data?.message === 'string' && response.data.message.length > 0) {
      return response.data.message;
    }
  }
  if (error instanceof Error && error.message.length > 0) {
    return error.message;
  }
  return 'Failed to send challenge';
}

export function useActiveBattles() {
  return useQuery({
    queryKey: ['battles', 'active'],
    queryFn: async () => {
      const response = await apiClient.get('/battles');
      return extractData<BattleRecord[]>(response);
    },
  });
}

export function useChallengeUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (opponentId: string) => {
      const response = await apiClient.post('/battles/challenge', {
        opponentId,
        category: 'global',
      });
      return extractData(response);
    },
    onSuccess: () => {
      toast.success('Challenge sent successfully!');
      queryClient.invalidateQueries({ queryKey: ['battles'] });
    },
    onError: (error: unknown) => {
      toast.error(getApiErrorMessage(error));
    },
  });
}

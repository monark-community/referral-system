"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { useAuth } from "@/contexts/auth-context";
import {
  getCampaigns,
  getCampaignWinners,
  getMyCampaigns,
  getMyDirectRewards,
  getMyPreVerifiedRewards,
} from "./campaigns";

export function useCampaignBoard() {
  const { isAuthenticated, user } = useAuth();
  return useQuery({
    queryKey: ["campaigns", user?.id, "board"],
    queryFn: getCampaigns,
    enabled: isAuthenticated,
    refetchInterval: 5000,
  });
}

export function useMyCampaigns() {
  const { isAuthenticated, user } = useAuth();
  return useQuery({
    queryKey: ["campaigns", user?.id, "mine"],
    queryFn: getMyCampaigns,
    enabled: isAuthenticated,
    refetchInterval: 5000,
  });
}

/** The signed-in user's listener-confirmed native-chain reward balance and activity. */
export function useMyDirectRewards() {
  const { isAuthenticated, user } = useAuth();
  return useQuery({
    queryKey: ["campaigns", user?.id, "direct-rewards"],
    queryFn: getMyDirectRewards,
    enabled: isAuthenticated,
    refetchInterval: 5000,
  });
}

/** Every pre-verified campaign that lists the signed-in user's wallet, with its claim. */
export function useMyPreVerifiedRewards() {
  const { isAuthenticated, user } = useAuth();
  return useQuery({
    queryKey: ["campaigns", user?.id, "pre-verified-rewards"],
    queryFn: getMyPreVerifiedRewards,
    enabled: isAuthenticated,
    refetchInterval: 5000,
  });
}

export const campaignWinnersKey = (userId?: string, campaignId?: string) => [
  "campaigns",
  userId,
  campaignId,
  "winners",
];

/** The creator's list of a pre-verified campaign's winners, and the money it still needs. */
export function useCampaignWinners(campaignId: string, enabled = true) {
  const { user } = useAuth();
  return useQuery({
    queryKey: campaignWinnersKey(user?.id, campaignId),
    queryFn: () => getCampaignWinners(campaignId),
    enabled,
    refetchInterval: 5000,
  });
}

export function useRefreshCampaigns() {
  const client = useQueryClient();
  const { refreshUser } = useAuth();
  return useCallback(async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: ["campaigns"] }),
      client.invalidateQueries({ queryKey: ["referral-reward-history"] }),
      client.invalidateQueries({ queryKey: ["user-milestone"] }),
      refreshUser(),
    ]);
  }, [client, refreshUser]);
}

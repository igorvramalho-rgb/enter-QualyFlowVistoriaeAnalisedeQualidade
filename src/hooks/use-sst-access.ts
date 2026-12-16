import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/hooks/auth-context";
import { fetchMySstRoles, type MySstRole, type SstRole } from "@/lib/sst";

export function useSstAccess() {
  const { profile } = useAuth();
  const userId = profile?.userId ?? null;
  const profileStatus = profile?.status ?? null;
  const isPlatformAdmin = profile?.role === "gestor" && profileStatus === "ativo";
  const [roles, setRoles] = useState<MySstRole[]>([]);
  const [loading, setLoading] = useState(
    () => Boolean(userId && profileStatus === "ativo" && !isPlatformAdmin),
  );

  useEffect(() => {
    if (!userId || profileStatus !== "ativo") {
      setRoles([]);
      setLoading(false);
      return;
    }
    if (isPlatformAdmin) {
      setRoles([]);
      setLoading(false);
      return;
    }

    let active = true;
    setLoading(true);
    fetchMySstRoles(userId)
      .then((rows) => {
        if (active) setRoles(rows);
      })
      .catch(() => {
        if (active) setRoles([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [userId, profileStatus, isPlatformAdmin]);

  const roleFor = useCallback(
    (companyId: string): SstRole | null => {
      if (isPlatformAdmin) return "sst_admin";
      return roles.find((row) => row.company_id === companyId)?.role ?? null;
    },
    [isPlatformAdmin, roles],
  );

  return {
    isPlatformAdmin,
    roles,
    loading,
    hasAccess: isPlatformAdmin || roles.length > 0,
    roleFor,
  };
}

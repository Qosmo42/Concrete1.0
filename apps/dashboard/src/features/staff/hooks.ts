/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { useQuery } from "@tanstack/react-query";
import { listRoles, listStaff, listTeams } from "../../api/admin";
import { qk } from "../../api/queryKeys";

export const useStaffList = () => useQuery({ queryKey: qk.staff, queryFn: listStaff });
export const useTeamList = () => useQuery({ queryKey: qk.teams, queryFn: listTeams });
export const useRolesQuery = () => useQuery({ queryKey: qk.roles, queryFn: listRoles });

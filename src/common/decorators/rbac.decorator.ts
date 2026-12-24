import { SetMetadata } from "@nestjs/common";

export const RBAC_PERMISSION_KEY = "rbac_permission";

export const RBACPermission = (permission: string) =>
    SetMetadata(RBAC_PERMISSION_KEY, permission)



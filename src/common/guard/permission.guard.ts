
import {
    CanActivate,
    ExecutionContext,
    Injectable,
    ForbiddenException,
    UnauthorizedException
} from "@nestjs/common";

import { Reflector } from "@nestjs/core";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";

import {
    Permissions,
    PermissionsDocument
} from "src/role/schema/permissions.schema";

import {
    Role,
    RoleDocument
} from "src/role/schema/role.schema";
import { RBAC_PERMISSION_KEY } from "../decorators/rbac.decorator";

@Injectable()
export class PermissionGuard implements CanActivate {
    constructor(
        private readonly reflector: Reflector,

        @InjectModel(Permissions.name)
        private readonly permissionModel: Model<PermissionsDocument>,

        @InjectModel(Role.name)
        private readonly roleModel: Model<RoleDocument>,
    ) { }

    async canActivate(context: ExecutionContext): Promise<boolean> {
        const requiredPermission = this.reflector.getAllAndOverride<string>(
            RBAC_PERMISSION_KEY,
            [context.getHandler(), context.getClass()],
        );

        if (!requiredPermission) {
            return true;
        }

        const request = context.switchToHttp().getRequest();

        const user = request.user as Record<string, unknown> | undefined;

        if (!user) {
            throw new UnauthorizedException("Authentication required");
        }

        if (typeof user.role === "string" && user.role.toUpperCase() === "SUPER_ADMIN") {
            return true;
        }

        const roleId = user.roleId;

        if (!roleId || !Types.ObjectId.isValid(String(roleId))) {
            throw new ForbiddenException("User role not found");
        }

        const role = await this.roleModel.findById(roleId).populate({
            path: "permissions",
            model: this.permissionModel,
        });

        if (!role) {
            throw new ForbiddenException("Role not found");
        }

        const permissions = (
            role as unknown as {
                permissions: PermissionsDocument[]
            }
        ).permissions ?? [];

        const hasPermission = permissions.some(
            (permission) => permission.name === requiredPermission
        );

        if (!hasPermission) {
            throw new ForbiddenException("Permission denied");
        }

        request.role = role;
        request.permissions = permissions;

        return true;
    }
}

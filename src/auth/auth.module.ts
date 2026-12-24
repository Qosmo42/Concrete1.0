import { Module } from "@nestjs/common";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { JwtModule } from "@nestjs/jwt";
import { MongooseModule } from "@nestjs/mongoose";
import { Role, RoleSchema } from "src/role/schema/role.schema";
import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { JwtStrategy } from "./jwt.strategy";
import { Profile, ProfileSchema } from "src/profile/schema/profile.schema";
import { Permissions, PermissionsSchema } from "src/role/schema/permissions.schema";
import { PassportModule } from "@nestjs/passport";
import { EmailService } from "src/email/email.service";
import { User, UserSchema } from "src/users/users.schema";
import { AuditLog, AuditLogSchema } from "src/auditlog/schema/auditlog.schema";
import { AuditLogService } from "src/auditlog/auditlog.service";
import { AuditLogModule } from "src/auditlog/auditlog.module";
import { Token, TokenSchema } from "./schemas/token.schema";

@Module({
    imports: [
        ConfigModule,
        PassportModule,
        AuditLogModule,
        JwtModule.registerAsync({
            imports: [ConfigModule],
            inject: [ConfigService],
            useFactory: (config: ConfigService) => ({
                secret: config.getOrThrow<string>('JWT_SECRET'),
                signOptions: { expiresIn: '15m'}
            })
        }),

        MongooseModule.forFeature([
            { name: User.name, schema: UserSchema },
            { name: Role.name, schema: RoleSchema },
            { name: Profile.name, schema: ProfileSchema },
            { name: Permissions.name, schema: PermissionsSchema },
            { name: AuditLog.name, schema: AuditLogSchema },
            { name: Token.name, schema: TokenSchema },
        ])
    ],

    controllers: [AuthController],
    providers: [AuthService, JwtStrategy, EmailService],
    exports: [JwtModule, AuthService]
})

export class AuthModule { }
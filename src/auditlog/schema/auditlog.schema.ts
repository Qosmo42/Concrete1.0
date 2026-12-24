import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type AuditLogDocument = HydratedDocument<AuditLog>;

export enum AuditlogTypes {
    AUTH = 'AUTH',
    PROFILE = 'PROFILE',
    NOTIFICATION = 'NOTIFICATION',
}

export enum SubAuditlogTypes {
    AUTH_LOGIN = 'LOGIN',
    AUTH_LOGOUT = 'LOGOUT',
    AUTH_REGISTER = 'REGISTER',
    AUTH_PASSWORD_CHANGE = 'PASSWORD_CHANGE',
    AUTH_PASSWORD_RESET = 'PASSWORD_RESET',
    AUTH_TOKEN_REFRESH = 'TOKEN_REFRESH',
    AUTH_FAILED_LOGIN = 'FAILED_LOGIN',

    PROFILE_UPDATE = 'PROFILE_UPDATE',
    PROFILE_IMAGE_UPDATE = 'PROFILE_IMAGE_UPDATE',

    NOTIFICATION_CREATE = 'NOTIFICATION_CREATE',
    NOTIFICATION_READ = 'NOTIFICATION_READ',
}

@Schema({ timestamps: true, collection: 'auditlog' })
export class AuditLog {
    @Prop({ required: true, lowercase: true, trim: true })
    email!: string;

    @Prop({ required: true, type: Types.ObjectId, ref: 'User' })
    user!: Types.ObjectId;

    @Prop({ required: true, enum: AuditlogTypes, default: AuditlogTypes.AUTH })
    auditlogtpyes!: AuditlogTypes;

    @Prop({ required: true, enum: SubAuditlogTypes })
    subAuditlogType!: SubAuditlogTypes;

    @Prop({ required: true })
    audit_desc!: string

    @Prop({ type: String })
    ipAddress?: string;

    @Prop({ type: String })
    userAgent?: string;

    @Prop({ type: String })
    description?: string;

    @Prop({ type: Date })
    createdAt?: Date;

    @Prop({ type: Date })
    updatedAt?: Date;
}

export const AuditLogSchema = SchemaFactory.createForClass(AuditLog);
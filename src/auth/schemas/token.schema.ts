
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type TokenDocument = HydratedDocument<Token>;

export enum TokenTypes {
    EMAIL_VERIFY = "EMAIL_VERIFY",
    PASSWORD_RESET = 'PASSWORD_RESET',
    REFRESH_TOKEN = "REFRESH_TOKEN",
    LOGIN = 'LOGIN',
}

@Schema({ timestamps: true, collection: 'tokens' })
export class Token {
    @Prop({ required: true, type: Types.ObjectId, ref: 'User', index: true })
    user!: Types.ObjectId;

    @Prop({ required: true, enum: TokenTypes })
    type!: TokenTypes;

    @Prop({ required: true, unique: true, index: true })
    tokenHash!: string;

    @Prop({ required: true, type: Date, index: true })
    expiresAt!: Date;

    @Prop({ type: Boolean, default: false })
    isUsed!: boolean;

    @Prop({ type: Date })
    usedAt?: Date;

    @Prop({ type: String })
    ipAddress?: string;

    @Prop({ type: String })
    userAgent?: string;

    @Prop({ type: Date })
    createdAt?: Date;

    @Prop({ type: Date })
    updatedAt?: Date;
}

export const TokenSchema = SchemaFactory.createForClass(Token);

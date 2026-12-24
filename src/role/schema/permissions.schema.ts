import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Types, Schema as MongooseSchema } from "mongoose";

export type PermissionsDocument = Permissions & Document;

@Schema({ timestamps: true })
export class Permissions {
    @Prop({ unique: true, required: true, trim: true })
    name!: string;
}

export const PermissionsSchema = SchemaFactory.createForClass(Permissions);
import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";

export type UserDocument = User & Document;
@Schema ({timestamps: true}) //mongodb schema, timestamps of add or update of the data (true)
export class User {     //data soruce what kinds of datas should be there
    createdAt: Date;
    updatedAt: Date;

    @Prop({required: true, trim: true}) //labeling of the data trim: true means no whitespace
    name: string;
    
    @Prop({required: true, unique: true, trim: true, lowercase: true}) //save data in lowercase
    email: string;

    @Prop({required: true, unique: true, trim: true, lowercase: true})
    username: string;

    @Prop({required: [true,  'Password is required.'], trim: true})
    password: string;

    @Prop({type: String, required: true, default: 'user'})
    role: string;
}

export const UsersSchema = SchemaFactory.createForClass(User);


import { Injectable, NotFoundException } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { User, UserDocument } from "src/users/users.schema";
import { AuditLog, AuditLogDocument, AuditlogTypes, SubAuditlogTypes } from "./schema/auditlog.schema";

@Injectable()
export class AuditLogService {
    constructor(
        @InjectModel(User.name)
        private readonly userModel: Model<UserDocument>,

        @InjectModel(AuditLog.name)
        private readonly auditlogModel: Model<AuditLogDocument>,
    ) { }

    async create(
        userId: string,
        auditlogTypes: AuditlogTypes,
        subAuditlogType: SubAuditlogTypes,
        options?: {
            ipAddress?: string;
            userAgent?: string;
            description?: string;
        }
    ): Promise<AuditLogDocument> {
        const user = await this.userModel.findById(userId);

        if (!user) {
            throw new NotFoundException("The User Cannot be found");
        }

        return await this.auditlogModel.create({
            email: user.email,
            user: new Types.ObjectId(userId),
            auditlogtpyes: auditlogTypes,
            subAuditlogType,
            ipAddress: options?.ipAddress,
            userAgent: options?.userAgent,
            description: options?.description,
        });
    }

    async findByUser(userId: string): Promise<AuditLogDocument[]> {
        return await this.auditlogModel.find({ user: new Types.ObjectId(userId) })
            .sort({ createdAt: -1 })
            .exec();
    }


    async findAll(): Promise<AuditLogDocument[]> {
        return await this.auditlogModel.find()
            .sort({ createdAt: -1 })
            .exec();
    }

    async findByType(
        subAuditlogType: SubAuditlogTypes
    ): Promise<AuditLogDocument[]> {
        return await this.auditlogModel
            .find({
                subAuditlogType,
                auditlogtpyes: AuditlogTypes.AUTH
            })
            .sort({ createdAt: -1 })
            .exec();
    }
}
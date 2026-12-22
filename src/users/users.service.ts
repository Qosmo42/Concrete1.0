import { BadRequestException, Injectable } from '@nestjs/common';
import { CreateUserDto } from './dto/create-user.dto.js';
import { UpdateUserDto } from './dto/update-user.dto.js';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { User, UserDocument } from './entities/user.entity.js';
import bcrypt from 'bcryptjs';

@Injectable()
export class UsersService {
   constructor(
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>
  ) {}
  async create(createUserDto: CreateUserDto) {
    const existingUsername = await this.userModel.findOne({username: createUserDto.username})
    if (existingUsername){
      throw new BadRequestException ('Username already exists.');
    }
    const existingEmail = await this.userModel.findOne({email: createUserDto.email});
    if (existingEmail) {
      throw new BadRequestException ('Email already exists');
    }   
    const hashedPassword = await bcrypt.hash(createUserDto.password, 10); //10 times algorithm runs like sorting number for 10 times. genreally we use 10
    const createdUser = new this.userModel({
      ...createUserDto,
      password: hashedPassword,
      role: 'user',
    });
    const savedUser = await createdUser.save();
    return {
      id: savedUser._id,
      name: savedUser.name,
      email: savedUser.email,
      username: savedUser.username,
      role: savedUser.role,
      createdAt: savedUser.createdAt,
      updatedAt: savedUser.updatedAt,
    };
  }

  findAll() {
    return `This action returns all users`;
  }

  findOne(id: number) {
    return `This action returns a #${id} user`;
  }

  update(id: number, updateUserDto: UpdateUserDto) {
    return `This action updates a #${id} user`;
  }

  remove(id: number) {
    return `This action removes a #${id} user`;
  }
}

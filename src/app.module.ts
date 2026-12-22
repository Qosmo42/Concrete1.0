import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { UsersModule } from './users/users.module.js';
import { MongooseModule } from '@nestjs/mongoose';

@Module({
  imports: [
    //Mongo Module
    MongooseModule.forRoot(
    process.env.MONGO_URL ?? 'mongodb://localhost:27017/overpace_backend'),
    UsersModule
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}

import {
  Bind,
  Body,
  Controller,
  Delete,
  Dependencies,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { validationPipe } from '../common/validation.pipe';
import { CreateLoanDto } from './dto/create-loan.dto';
import { UpdateLoanDto } from './dto/update-loan.dto';
import { LoansService } from './loans.service';

@Controller('loans')
@UseGuards(JwtAuthGuard)
@Dependencies(LoansService)
export class LoansController {
  constructor(loansService) {
    this.loansService = loansService;
  }

  @Get()
  @Bind(Req())
  findAll(request) {
    return this.loansService.findMyLoans(request.user.sub);
  }

  @Post()
  @Bind(Req(), Body(validationPipe(CreateLoanDto)))
  create(request, body) {
    return this.loansService.create(body, request.user.sub);
  }

  @Post(':id')
  @HttpCode(HttpStatus.OK)
  @Bind(Req(), Param('id'), Body(validationPipe(UpdateLoanDto)))
  updateFromForm(request, id, body) {
    return this.loansService.updateStatus(id, body, request.user.sub);
  }

  @Patch(':id')
  @Bind(Req(), Param('id'), Body(validationPipe(UpdateLoanDto)))
  update(request, id, body) {
    return this.loansService.updateStatus(id, body, request.user.sub);
  }

  @Delete(':id')
  @Bind(Req(), Param('id'))
  remove(request, id) {
    return this.loansService.remove(id, request.user.sub);
  }
}
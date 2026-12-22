import {
  BadRequestException,
  Dependencies,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Book } from '../books/book.entity';
import { Loan } from './loan.entity';

@Injectable()
@Dependencies(getRepositoryToken(Loan), getRepositoryToken(Book), ConfigService)
export class LoansService {
  constructor(loansRepository, booksRepository, config) {
    this.loansRepository = loansRepository;
    this.booksRepository = booksRepository;
    this.config = config;
  }

  toResponse(loan) {
    const appUrl = this.config.get('APP_URL') || 'http://localhost:3000';
    return {
      id: loan.id,
      user_id: loan.user_id,
      book_id: loan.book_id,
      status: loan.status,
      created_at: loan.created_at,
      updated_at: loan.updated_at,
      user: loan.user
        ? { id: loan.user.id, name: loan.user.name, email: loan.user.email }
        : null,
      book: loan.book
        ? {
            id: loan.book.id,
            title: loan.book.title,
            author: loan.book.author,
            stock: loan.book.stock,
            cover_url: loan.book.cover_path
              ? `${appUrl}/api/books/${loan.book.id}/cover`
              : null,
          }
        : null,
    };
  }

  async findEntity(id) {
    const loan = await this.loansRepository.findOne({
      where: { id: Number(id) },
      relations: { user: true, book: true },
    });
    if (!loan) throw new NotFoundException('Data peminjaman tidak ditemukan');
    return loan;
  }

  async findOwnedLoan(id, userId) {
    const loan = await this.findEntity(id);
    if (loan.user_id !== Number(userId)) {
      throw new ForbiddenException(
        'Anda tidak memiliki izin untuk mengakses peminjaman ini',
      );
    }
    return loan;
  }

  async findMyLoans(userId) {
    const loans = await this.loansRepository.find({
      where: { user_id: Number(userId) },
      relations: { user: true, book: true },
      order: { created_at: 'DESC' },
    });
    return loans.map((loan) => this.toResponse(loan));
  }

  async create(data, userId) {
    const book = await this.booksRepository.findOne({
      where: { id: Number(data.book_id) },
    });
    if (!book) {
      throw new NotFoundException('Buku tidak ditemukan');
    }
    if (book.stock < 1) {
      throw new BadRequestException('Stok buku sedang habis');
    }

    book.stock -= 1;
    await this.booksRepository.save(book);

    const loan = await this.loansRepository.save(
      this.loansRepository.create({
        user_id: Number(userId),
        book_id: book.id,
        status: 'Dipinjam',
      }),
    );

    return this.toResponse(await this.findEntity(loan.id));
  }

  async updateStatus(id, data, userId) {
    const loan = await this.findOwnedLoan(id, userId);
    const nextStatus = data.status ?? 'Dikembalikan';

    if (loan.status !== 'Dikembalikan' && nextStatus === 'Dikembalikan') {
      const book = await this.booksRepository.findOne({
        where: { id: loan.book_id },
      });
      if (book) {
        book.stock += 1;
        await this.booksRepository.save(book);
      }
    }

    loan.status = nextStatus;
    await this.loansRepository.save(loan);
    return this.toResponse(await this.findEntity(loan.id));
  }

  async remove(id, userId) {
    const loan = await this.findOwnedLoan(id, userId);

    if (loan.status === 'Dipinjam') {
      const book = await this.booksRepository.findOne({
        where: { id: loan.book_id },
      });
      if (book) {
        book.stock += 1;
        await this.booksRepository.save(book);
      }
    }

    await this.loansRepository.remove(loan);
    return { message: 'Data peminjaman berhasil dihapus' };
  }
}
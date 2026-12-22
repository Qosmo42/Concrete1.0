import {
  Dependencies,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { getRepositoryToken } from '@nestjs/typeorm';
import { existsSync } from 'node:fs';
import { Book } from './book.entity';
import { deleteStoredCover } from './cover-upload.config';

@Injectable()
@Dependencies(getRepositoryToken(Book), ConfigService)
export class BooksService {
  constructor(booksRepository, config) {
    this.booksRepository = booksRepository;
    this.config = config;
  }

  toResponse(book) {
    const appUrl = this.config.get('APP_URL') || 'http://localhost:3000';
    return {
      id: book.id,
      judul: book.judul,
      penulis: book.penulis,
      isbn: book.isbn,
      penerbit: book.penerbit,
      tahun_terbit: book.tahun_terbit,
      stok: book.stok,
      deskripsi: book.deskripsi,
      cover_name: book.cover_name,
      cover_url: book.cover_path ? `${appUrl}/api/books/${book.id}/cover` : null,
      created_at: book.created_at,
      updated_at: book.updated_at,
    };
  }

  async findEntity(id) {
    const book = await this.booksRepository.findOne({ where: { id: Number(id) } });
    if (!book) throw new NotFoundException('Buku tidak ditemukan');
    return book;
  }

  async findAll() {
    const books = await this.booksRepository.find({
      order: { created_at: 'DESC' },
    });
    return books.map((book) => this.toResponse(book));
  }

  async findOne(id) {
    return this.toResponse(await this.findEntity(id));
  }

  async create(data, file) {
    const book = await this.booksRepository.save(
      this.booksRepository.create({
        judul: data.judul,
        penulis: data.penulis,
        isbn: data.isbn ?? null,
        penerbit: data.penerbit ?? null,
        tahun_terbit: data.tahun_terbit ?? null,
        stok: data.stok,
        deskripsi: data.deskripsi ?? null,
        cover_name: file ? file.originalname : null,
        cover_path: file ? file.path : null,
      }),
    );
    return this.findOne(book.id);
  }

  async update(id, data, file) {
    let book;
    try {
      book = await this.findEntity(id);
    } catch (error) {
      deleteStoredCover(file?.path);
      throw error;
    }

    if (data.judul !== undefined) book.judul = data.judul;
    if (data.penulis !== undefined) book.penulis = data.penulis;
    if (data.isbn !== undefined) book.isbn = data.isbn;
    if (data.penerbit !== undefined) book.penerbit = data.penerbit;
    if (data.tahun_terbit !== undefined) book.tahun_terbit = data.tahun_terbit;
    if (data.stok !== undefined) book.stok = data.stok;
    if (data.deskripsi !== undefined) book.deskripsi = data.deskripsi;

    if (file) {
      deleteStoredCover(book.cover_path);
      book.cover_name = file.originalname;
      book.cover_path = file.path;
    } else if (data.remove_cover === '1') {
      deleteStoredCover(book.cover_path);
      book.cover_name = null;
      book.cover_path = null;
    }

    await this.booksRepository.save(book);
    return this.findOne(book.id);
  }

  async remove(id) {
    const book = await this.findEntity(id);
    deleteStoredCover(book.cover_path);
    await this.booksRepository.remove(book);
    return { message: 'Buku berhasil dihapus' };
  }

  async findCover(id) {
    const book = await this.findEntity(id);
    if (!book.cover_path || !existsSync(book.cover_path)) {
      throw new NotFoundException('Sampul buku tidak ditemukan');
    }
    return book;
  }
}
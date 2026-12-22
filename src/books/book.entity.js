import {
  Column,
  CreateDateColumn,
  Entity,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Loan } from '../loans/loan.entity';

@Entity('books')
export class Book {
  @PrimaryGeneratedColumn()
  id;

  @Column({ type: 'varchar', length: 200 })
  judul;

  @Column({ type: 'varchar', length: 150 })
  penulis;

  @Column({ type: 'varchar', length: 50, nullable: true })
  isbn;

  @Column({ type: 'varchar', length: 150, nullable: true })
  penerbit;

  @Column({ type: 'int', nullable: true })
  tahun_terbit;

  @Column({ type: 'int', default: 1 })
  stok;

  @Column({ type: 'text', nullable: true })
  deskripsi;

  @Column({ type: 'varchar', length: 255, nullable: true })
  cover_name;

  @Column({ type: 'varchar', length: 255, nullable: true })
  cover_path;

  @CreateDateColumn()
  created_at;

  @UpdateDateColumn()
  updated_at;

  @OneToMany(() => Loan, (loan) => loan.book)
  loans;
}
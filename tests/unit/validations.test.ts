/**
 * Unit Tests for lib/validations.ts
 * Covers loginSchema, registerSchema, and appointmentSchema
 */
import { describe, it, expect } from 'vitest';
import { loginSchema, registerSchema, appointmentSchema } from '../../lib/validations';

// ─────────────────────────────────────────────────────────
// loginSchema
// ─────────────────────────────────────────────────────────
describe('loginSchema', () => {
  it('should pass with valid email and password', () => {
    const result = loginSchema.safeParse({
      email: 'admin@waruwenjo.com',
      password: 'Secure@123',
    });
    expect(result.success).toBe(true);
    expect(result.error).toBeUndefined();
  });

  it('should fail when email is empty', () => {
    const result = loginSchema.safeParse({ email: '', password: 'Secure@123' });
    expect(result.success).toBe(false);
    expect(result.error?.errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ message: 'Email is required' })])
    );
  });

  it('should fail when email format is invalid', () => {
    const result = loginSchema.safeParse({ email: 'not-an-email', password: 'Secure@123' });
    expect(result.success).toBe(false);
    expect(result.error?.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ message: 'Please enter a valid email address' }),
      ])
    );
  });

  it('should fail when email has no domain', () => {
    const result = loginSchema.safeParse({ email: 'user@', password: 'Secure@123' });
    expect(result.success).toBe(false);
  });

  it('should fail when email has spaces', () => {
    const result = loginSchema.safeParse({ email: 'user @test.com', password: 'Secure@123' });
    expect(result.success).toBe(false);
  });

  it('should fail when password is empty', () => {
    const result = loginSchema.safeParse({ email: 'test@test.com', password: '' });
    expect(result.success).toBe(false);
    expect(result.error?.errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ message: 'Password is required' })])
    );
  });

  it('should fail when password is shorter than 6 characters', () => {
    const result = loginSchema.safeParse({ email: 'test@test.com', password: '12345' });
    expect(result.success).toBe(false);
    expect(result.error?.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ message: 'Password must be at least 6 characters' }),
      ])
    );
  });

  it('should pass with password exactly 6 characters', () => {
    const result = loginSchema.safeParse({ email: 'test@test.com', password: '123456' });
    expect(result.success).toBe(true);
  });

  it('should return multiple errors when both fields are empty', () => {
    const result = loginSchema.safeParse({ email: '', password: '' });
    expect(result.success).toBe(false);
    expect(result.error?.errors.length).toBe(2);
  });

  it('should fail with both email invalid and password too short', () => {
    const result = loginSchema.safeParse({ email: 'bad', password: '12' });
    expect(result.success).toBe(false);
    expect(result.error?.errors.length).toBe(2);
  });
});

// ─────────────────────────────────────────────────────────
// registerSchema
// ─────────────────────────────────────────────────────────
describe('registerSchema', () => {
  const validData = {
    fullName: 'John Doe',
    email: 'john@example.com',
    password: 'StrongP@ss1',
  };

  it('should pass with valid registration data', () => {
    const result = registerSchema.safeParse(validData);
    expect(result.success).toBe(true);
    expect(result.error).toBeUndefined();
  });

  it('should fail when fullName is empty', () => {
    const result = registerSchema.safeParse({ ...validData, fullName: '' });
    expect(result.success).toBe(false);
    expect(result.error?.errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ message: 'Full name is required' })])
    );
  });

  it('should fail when fullName is only 1 character', () => {
    const result = registerSchema.safeParse({ ...validData, fullName: 'A' });
    expect(result.success).toBe(false);
    expect(result.error?.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ message: 'Full name must be at least 2 characters' }),
      ])
    );
  });

  it('should pass when fullName is exactly 2 characters', () => {
    const result = registerSchema.safeParse({ ...validData, fullName: 'AB' });
    expect(result.success).toBe(true);
  });

  it('should fail when email is invalid', () => {
    const result = registerSchema.safeParse({ ...validData, email: 'invalid' });
    expect(result.success).toBe(false);
  });

  it('should fail when password is shorter than 8 characters', () => {
    const result = registerSchema.safeParse({ ...validData, password: 'Short1' });
    expect(result.success).toBe(false);
    expect(result.error?.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ message: 'Password must be at least 8 characters' }),
      ])
    );
  });

  it('should pass with password exactly 8 characters', () => {
    const result = registerSchema.safeParse({ ...validData, password: '12345678' });
    expect(result.success).toBe(true);
  });

  it('should return 3 errors when all fields are empty', () => {
    const result = registerSchema.safeParse({ fullName: '', email: '', password: '' });
    expect(result.success).toBe(false);
    expect(result.error?.errors.length).toBe(3);
  });
});

// ─────────────────────────────────────────────────────────
// appointmentSchema
// ─────────────────────────────────────────────────────────
describe('appointmentSchema', () => {
  const validAppointment = {
    fullName: 'Jane Smith',
    email: 'jane@example.com',
    phone: '+1234567890',
    country: 'India',
    treatmentType: 'Orthopedic Surgery',
    preferredDate: '2026-12-15',
  };

  it('should pass with valid appointment data', () => {
    const result = appointmentSchema.safeParse(validAppointment);
    expect(result.success).toBe(true);
    expect(result.error).toBeUndefined();
  });

  it('should fail when fullName is empty', () => {
    const result = appointmentSchema.safeParse({ ...validAppointment, fullName: '' });
    expect(result.success).toBe(false);
  });

  it('should fail when fullName is only 1 character', () => {
    const result = appointmentSchema.safeParse({ ...validAppointment, fullName: 'A' });
    expect(result.success).toBe(false);
  });

  it('should fail when email is empty', () => {
    const result = appointmentSchema.safeParse({ ...validAppointment, email: '' });
    expect(result.success).toBe(false);
    expect(result.error?.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ message: 'Valid email is required' }),
      ])
    );
  });

  it('should fail when email format is invalid', () => {
    const result = appointmentSchema.safeParse({ ...validAppointment, email: 'noatsign' });
    expect(result.success).toBe(false);
  });

  it('should fail when phone is too short (< 8 chars)', () => {
    const result = appointmentSchema.safeParse({ ...validAppointment, phone: '12345' });
    expect(result.success).toBe(false);
    expect(result.error?.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ message: 'Valid phone number is required' }),
      ])
    );
  });

  it('should pass when phone is exactly 8 characters', () => {
    const result = appointmentSchema.safeParse({ ...validAppointment, phone: '12345678' });
    expect(result.success).toBe(true);
  });

  it('should fail when country is empty', () => {
    const result = appointmentSchema.safeParse({ ...validAppointment, country: '' });
    expect(result.success).toBe(false);
    expect(result.error?.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ message: 'Country is required' }),
      ])
    );
  });

  it('should fail when treatmentType is empty', () => {
    const result = appointmentSchema.safeParse({ ...validAppointment, treatmentType: '' });
    expect(result.success).toBe(false);
    expect(result.error?.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ message: 'Treatment type is required' }),
      ])
    );
  });

  it('should fail when preferredDate is empty', () => {
    const result = appointmentSchema.safeParse({ ...validAppointment, preferredDate: '' });
    expect(result.success).toBe(false);
    expect(result.error?.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ message: 'Preferred date is required' }),
      ])
    );
  });

  it('should return 6 errors when all fields are empty', () => {
    const result = appointmentSchema.safeParse({
      fullName: '',
      email: '',
      phone: '',
      country: '',
      treatmentType: '',
      preferredDate: '',
    });
    expect(result.success).toBe(false);
    expect(result.error?.errors.length).toBe(6);
  });

  it('should handle international phone formats', () => {
    const result = appointmentSchema.safeParse({
      ...validAppointment,
      phone: '+91-9876543210',
    });
    expect(result.success).toBe(true);
  });

  it('should accept long treatment type descriptions', () => {
    const result = appointmentSchema.safeParse({
      ...validAppointment,
      treatmentType: 'Comprehensive Knee Replacement Surgery with Rehabilitation',
    });
    expect(result.success).toBe(true);
  });
});

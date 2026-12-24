/**
 * Unit Tests for constants.tsx
 * Verifies navigation configuration and mock data integrity
 */
import { describe, it, expect } from 'vitest';

// Import only the data we can test without React rendering
// The NAVIGATION array contains React elements, so we test MOCK data instead
import { MOCK_HOSPITALS } from '../../constants';
import { FacilityType } from '../../types';

describe('MOCK_HOSPITALS', () => {
  it('should contain at least 2 hospitals', () => {
    expect(MOCK_HOSPITALS.length).toBeGreaterThanOrEqual(2);
  });

  it('should have unique IDs for all hospitals', () => {
    const ids = MOCK_HOSPITALS.map((h) => h.id);
    const uniqueIds = new Set(ids);
    expect(uniqueIds.size).toBe(ids.length);
  });

  it('should have name and city for every hospital', () => {
    MOCK_HOSPITALS.forEach((hospital) => {
      expect(hospital.name).toBeTruthy();
      expect(hospital.city).toBeTruthy();
    });
  });

  it('should have valid facility types', () => {
    const validTypes = Object.values(FacilityType);
    MOCK_HOSPITALS.forEach((hospital) => {
      if (hospital.type) {
        expect(validTypes).toContain(hospital.type);
      }
    });
  });

  it('should have valid email format for hospitals with emails', () => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    MOCK_HOSPITALS.forEach((hospital) => {
      if (hospital.email) {
        expect(hospital.email).toMatch(emailRegex);
      }
    });
  });

  it('should have ratings between 0 and 5', () => {
    MOCK_HOSPITALS.forEach((hospital) => {
      if (hospital.rating !== undefined) {
        expect(hospital.rating).toBeGreaterThanOrEqual(0);
        expect(hospital.rating).toBeLessThanOrEqual(5);
      }
    });
  });

  it('should have non-negative bed counts', () => {
    MOCK_HOSPITALS.forEach((hospital) => {
      if (hospital.bedCount !== undefined) {
        expect(hospital.bedCount).toBeGreaterThanOrEqual(0);
      }
    });
  });

  it('should have address for every hospital', () => {
    MOCK_HOSPITALS.forEach((hospital) => {
      expect(hospital.address).toBeTruthy();
    });
  });

  it('first hospital should be Metropolitan General Hospital', () => {
    expect(MOCK_HOSPITALS[0].name).toBe('Metropolitan General Hospital');
    expect(MOCK_HOSPITALS[0].city).toBe('New York');
    expect(MOCK_HOSPITALS[0].country).toBe('USA');
  });
});

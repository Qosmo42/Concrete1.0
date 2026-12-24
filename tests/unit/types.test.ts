/**
 * Unit Tests for types.ts
 * Verifies enum values, type structures, and data integrity
 */
import { describe, it, expect } from 'vitest';
import {
  LeadStatus,
  PatientStatus,
  PatientPriority,
  Gender,
  TaskPriority,
  FacilityType,
  ArrivalStatus,
} from '../../types';

describe('LeadStatus enum', () => {
  it('should have all 6 lead statuses', () => {
    expect(Object.values(LeadStatus)).toHaveLength(6);
  });

  it('should contain expected status values', () => {
    expect(LeadStatus.NEW).toBe('new');
    expect(LeadStatus.CONTACTED).toBe('contacted');
    expect(LeadStatus.QUALIFIED).toBe('qualified');
    expect(LeadStatus.PROPOSAL).toBe('proposal');
    expect(LeadStatus.WON).toBe('won');
    expect(LeadStatus.LOST).toBe('lost');
  });

  it('should follow a logical sales funnel progression', () => {
    const funnel = [
      LeadStatus.NEW,
      LeadStatus.CONTACTED,
      LeadStatus.QUALIFIED,
      LeadStatus.PROPOSAL,
      LeadStatus.WON,
    ];
    expect(funnel).toEqual(['new', 'contacted', 'qualified', 'proposal', 'won']);
  });
});

describe('PatientStatus enum', () => {
  it('should have all 6 patient statuses', () => {
    expect(Object.values(PatientStatus)).toHaveLength(6);
  });

  it('should contain expected status values', () => {
    expect(PatientStatus.REFERRAL).toBe('Referral');
    expect(PatientStatus.CONSULTATION).toBe('Consultation');
    expect(PatientStatus.TREATMENT_PLAN).toBe('Treatment Plan');
    expect(PatientStatus.ACTIVE_CARE).toBe('Active Care');
    expect(PatientStatus.POST_OP).toBe('Post-Op');
    expect(PatientStatus.DISCHARGED).toBe('Discharged');
  });

  it('should follow a logical patient journey', () => {
    const journey = [
      PatientStatus.REFERRAL,
      PatientStatus.CONSULTATION,
      PatientStatus.TREATMENT_PLAN,
      PatientStatus.ACTIVE_CARE,
      PatientStatus.POST_OP,
      PatientStatus.DISCHARGED,
    ];
    expect(journey).toHaveLength(6);
    expect(journey[0]).toBe('Referral');
    expect(journey[journey.length - 1]).toBe('Discharged');
  });
});

describe('PatientPriority enum', () => {
  it('should have 3 priority levels', () => {
    expect(Object.values(PatientPriority)).toHaveLength(3);
  });

  it('should contain Emergency, Urgent, Standard', () => {
    expect(PatientPriority.EMERGENCY).toBe('Emergency');
    expect(PatientPriority.URGENT).toBe('Urgent');
    expect(PatientPriority.STANDARD).toBe('Standard');
  });
});

describe('Gender enum', () => {
  it('should have 4 gender options', () => {
    expect(Object.values(Gender)).toHaveLength(4);
  });

  it('should contain all expected values', () => {
    expect(Gender.MALE).toBe('Male');
    expect(Gender.FEMALE).toBe('Female');
    expect(Gender.OTHER).toBe('Other');
    expect(Gender.PREFER_NOT_TO_SAY).toBe('Prefer not to say');
  });
});

describe('TaskPriority enum', () => {
  it('should have 3 priority levels', () => {
    expect(Object.values(TaskPriority)).toHaveLength(3);
  });

  it('should contain Low, Medium, High', () => {
    expect(TaskPriority.LOW).toBe('Low');
    expect(TaskPriority.MEDIUM).toBe('Medium');
    expect(TaskPriority.HIGH).toBe('High');
  });
});

describe('FacilityType enum', () => {
  it('should have 5 facility types', () => {
    expect(Object.values(FacilityType)).toHaveLength(5);
  });

  it('should contain all expected facility types', () => {
    expect(FacilityType.HOSPITAL).toBe('Hospital');
    expect(FacilityType.CLINIC).toBe('Clinic');
    expect(FacilityType.LAB).toBe('Laboratory');
    expect(FacilityType.PHARMACY).toBe('Pharmacy');
    expect(FacilityType.OTHER).toBe('Other');
  });
});

describe('ArrivalStatus enum', () => {
  it('should have 5 arrival statuses', () => {
    expect(Object.values(ArrivalStatus)).toHaveLength(5);
  });

  it('should contain all expected arrival statuses', () => {
    expect(ArrivalStatus.EXPECTED).toBe('Expected');
    expect(ArrivalStatus.LANDED).toBe('Landed');
    expect(ArrivalStatus.PICKED_UP).toBe('Picked Up');
    expect(ArrivalStatus.AT_FACILITY).toBe('At Facility');
    expect(ArrivalStatus.DELAYED).toBe('Delayed');
  });

  it('should follow a logical arrival flow', () => {
    const flow = [
      ArrivalStatus.EXPECTED,
      ArrivalStatus.LANDED,
      ArrivalStatus.PICKED_UP,
      ArrivalStatus.AT_FACILITY,
    ];
    expect(flow[0]).toBe('Expected');
    expect(flow[flow.length - 1]).toBe('At Facility');
  });
});

# PHASE 2: Identity, Registration and Account Security
## Implementation Plan for Mokha

**Status:** Ready for Implementation  
**Date:** 2026-12-21  
**GitHub Ref:** 9243978 (Remove sample listings)

---

## PHASE 1 COMPLETION AUDIT

### ✅ Phase 1 Deliverables (COMPLETED)

1. **Foundation & Build System**
   - Node.js 24+ setup
   - Modular build pipeline (`build.mjs`)
   - Local development server (`local.mjs`)
   - Automated testing framework (`test.mjs`)
   - CI/CD via GitHub Actions (`.github/workflows/`)
   - Firebase Hosting + Firestore configuration

2. **Design System (Royal-Blue & White)**
   - Unified color palette implementation
   - CSS modules: `home.css`, `candidate.css`, `employer.css`, `register.css`
   - Responsive mobile-first layout
   - Loading skeletons and empty states
   - Professional typography

3. **Development Environments**
   - Local SQLite database (Firebase Emulator equivalent)
   - Staging deployment (Firebase Hosting preview)
   - Production deployment (mokha.web.app)
   - Environment configuration via `/__/firebase/init.json`

4. **Code Quality Infrastructure**
   - Type checking (Node.js with module validation)
   - Linting patterns in codebase
   - Build validation
   - Automated testing before deployment

### ⚠️ Phase 1 Issues Identified

| Issue | Severity | Details | Impact on Phase 2 |
|-------|----------|---------|------------------|
| Sample jobs still referenced | Medium | `PUBLIC_CATALOG` hardcoded in `firebase-login.js` | Need to remove test data |
| Age validation limited | Medium | Only 18-23 year olds allowed; needs flexibility | Extends candidate eligibility |
| No separate candidate/employer reg paths | Low | Both use same Google flow | Need to streamline flows |
| Email verification required | Low | Good security; already enforced | No change needed |
| No password recovery flow | Low | Google auth only; acceptable | No action required |

---

## PHASE 2 SCOPE: Identity, Registration & Account Security

### Core Objectives

1. **Enhance Google Authentication** (Already 60% complete)
   - ✅ Firebase Authentication integration
   - ✅ Google Sign-In popup
   - ✅ Email verification enforcement
   - ✅ Session management
   - ⚠️ One Tap Sign-In (partially implemented)
   - 🔧 Account switching/linking
   - 🔧 Stronger admin auth controls

2. **Implement Complete Registration Flows**
   - 🔧 Separate candidate registration path
   - 🔧 Separate employer registration path
   - 🔧 Employer verification workflow
   - 🔧 Role-based access control (RBAC)
   - 🔧 Profile completion validation

3. **Account Security & Management**
   - 🔧 Account suspension capability
   - 🔧 Account deletion with data cleanup
   - 🔧 Session expiration handling
   - 🔧 Unauthorized access prevention
   - 🔧 Activity logging

4. **Firestore Security Rules**
   - ✅ Basic auth rules implemented
   - 🔧 Role-based access enforcement
   - 🔧 Document-level permissions
   - 🔧 Admin-only collection protection

5. **Data Models & Validation**
   - 🔧 User collection schema
   - 🔧 Candidate profile schema (enhanced)
   - 🔧 Employer profile schema
   - 🔧 Roles & permissions collection
   - 🔧 Activity audit log collection

---

## PHASE 2 DELIVERABLES

### 1. User Data Models (Firestore Collections)

#### **users/{uid}**
```
{
  uid: string (Firebase UID),
  email: string (verified),
  googleId: string,
  displayName: string,
  photoUrl: string,
  role: enum ['candidate', 'employer', 'admin'],
  status: enum ['active', 'suspended', 'deleted'],
  emailVerified: boolean,
  createdAt: timestamp,
  lastLoginAt: timestamp,
  loginCount: integer,
  metadata: {
    signInProvider: 'google.com',
    lastActivity: timestamp,
    deviceInfo: string (optional)
  }
}
```

#### **candidates/{uid}**
```
{
  userId: string (reference to users/{uid}),
  email: string,
  fullName: string,
  mobileNumber: string,
  dateOfBirth: string (ISO 8601),
  currentCity: string,
  preferredLocality: string,
  education: {
    institutionName: string,
    degree: string,
    year: integer
  },
  skills: [string],
  bio: string,
  experience: enum ['Fresher', 'Experienced'],
  languages: [string],
  availability: {
    weekdays: map (Mon-Sun) -> [startMin, endMin],
    minDaysPerWeek: integer,
    maxDaysPerWeek: integer,
    preferredShift: enum ['morning', 'afternoon', 'evening', 'night']
  },
  expectations: {
    minHourlyRate: number,
    maxHourlyRate: number,
    preferredIndustries: [string]
  },
  resume: {
    fileName: string,
    uploadedAt: timestamp,
    fileSize: integer
  },
  profilePhoto: {
    url: string,
    uploadedAt: timestamp
  },
  privacySettings: {
    profileVisible: boolean,
    emailVisible: boolean,
    phoneVisible: boolean
  },
  createdAt: timestamp,
  updatedAt: timestamp,
  status: enum ['incomplete', 'complete', 'suspended']
}
```

#### **employers/{uid}**
```
{
  userId: string (reference to users/{uid}),
  businessName: string,
  businessType: enum ['individual', 'partnership', 'pvt_ltd', 'startup', 'ngo'],
  registeredAddress: string,
  branchCity: string,
  branchArea: string,
  officialEmail: string,
  contactPersonName: string,
  mobileNumber: string,
  companyWebsite: string (optional),
  registrationNumber: string (optional),
  verificationStatus: enum ['pending', 'under_review', 'verified', 'rejected', 'suspended'],
  verificationDetails: {
    submittedAt: timestamp,
    reviewedBy: string (admin UID),
    reviewedAt: timestamp,
    rejectionReason: string (optional)
  },
  documentUrls: [string],
  createdAt: timestamp,
  updatedAt: timestamp
}
```

#### **organizations/{orgId}**
```
{
  name: string,
  businessName: string,
  owner: string (Firebase UID),
  createdBy: string,
  members: [
    {
      uid: string,
      role: enum ['owner', 'recruiter', 'admin'],
      addedAt: timestamp,
      addedBy: string
    }
  ],
  branchLocations: [
    {
      city: string,
      area: string,
      address: string
    }
  ],
  subscription: {
    plan: enum ['free', 'premium', 'enterprise'],
    monthlyPostingQuota: integer,
    postsUsedThisMonth: integer,
    quotaResetDate: timestamp
  },
  createdAt: timestamp,
  updatedAt: timestamp,
  status: enum ['active', 'suspended']
}
```

#### **roles/{roleId}**
```
{
  name: enum ['guest', 'candidate', 'employer', 'recruiter', 'employer_admin', 'reviewer', 'admin', 'super_admin'],
  permissions: [string],
  description: string,
  createdAt: timestamp
}
```

#### **auditLogs/{logId}**
```
{
  userId: string,
  action: string,
  resourceType: string,
  resourceId: string,
  previousState: object,
  newState: object,
  timestamp: timestamp,
  ipAddress: string (optional),
  userAgent: string (optional),
  status: enum ['success', 'failure'],
  errorMessage: string (optional)
}
```

---

### 2. Enhanced Firestore Security Rules

**New features:**
- Role-based access control (RBAC)
- Organization-level data isolation
- Admin-only operations
- Candidate profile privacy
- Employer data protection
- Audit log immutability

**File:** `firestore.rules` (enhanced version)

---

### 3. Registration Flows

#### **Candidate Registration Flow**
```
1. User visits mokha.web.app
2. Click "Browse Jobs" (guest access OK)
3. Click "Register" or "Save Job" (login required)
4. Google Sign-In popup
5. First-time: Redirect to /register (candidate path)
   - Full name (from Google profile)
   - Date of birth (must be ≥18)
   - Mobile number
   - Current city
   - Profile completion optional
6. Create candidate/{uid} record
7. Set users/{uid}.role = 'candidate'
8. Redirect to candidate dashboard
```

#### **Employer Registration Flow**
```
1. User visits mokha.web.app/#employer
2. Click "Register as Employer"
3. Google Sign-In (work email recommended)
4. First-time: Redirect to /register?role=employer
   - Business name
   - Business type
   - Registered address
   - Branch city/area
   - Contact person name
   - Mobile number
   - Company website (optional)
5. Create employers/{uid} record
6. Set status = 'pending'
7. Admin review required before posting jobs
8. Redirect to employer dashboard (with "awaiting approval" message)
```

---

### 4. Account Management Features

| Feature | Implementation | Status |
|---------|-----------------|--------|
| Account Suspension | Firestore rule enforcement, UI blocking | 🔧 New |
| Account Deletion | Soft delete (status = 'deleted'), data retention policy | 🔧 New |
| Session Expiration | Firebase auth token refresh, timeout UI | ✅ Exists |
| Password Reset | N/A (Google auth only) | ✅ OK |
| Account Linking | Google account linking | 🔧 Future |
| Multi-factor Auth | Available via Google | ⚠️ Optional |

---

### 5. API Endpoints (Backend via Cloud Functions or Worker)

#### Authentication

| Endpoint | Method | Purpose | Auth Required |
|----------|--------|---------|---|
| `/api/v1/auth/register` | POST | Create new candidate/employer | No |
| `/api/v1/auth/verify-email` | POST | Email verification callback | No |
| `/api/v1/auth/session` | GET | Get current session | Yes |
| `/api/v1/auth/logout` | POST | Revoke session | Yes |
| `/api/v1/auth/refresh-token` | POST | Refresh Firebase token | Yes |

#### User Management

| Endpoint | Method | Purpose | Auth Required |
|----------|--------|---------|---|
| `/api/v1/users/{uid}` | GET | Get user profile | Yes (self or admin) |
| `/api/v1/users/{uid}` | PUT | Update user profile | Yes (self) |
| `/api/v1/users/{uid}/suspend` | POST | Suspend account | Admin only |
| `/api/v1/users/{uid}/delete` | POST | Request account deletion | Yes (self) |
| `/api/v1/users/{uid}/activity` | GET | View activity log | Yes (self or admin) |

#### Candidate Profile

| Endpoint | Method | Purpose | Auth Required |
|----------|--------|---------|---|
| `/api/v1/candidates/{uid}` | POST | Create candidate profile | Candidate only |
| `/api/v1/candidates/{uid}` | GET | Get candidate profile | Yes (self) |
| `/api/v1/candidates/{uid}` | PUT | Update candidate profile | Yes (self) |
| `/api/v1/candidates/{uid}/resume` | POST | Upload resume | Yes (self) |

#### Employer Profile

| Endpoint | Method | Purpose | Auth Required |
|----------|--------|---------|---|
| `/api/v1/employers/{uid}` | POST | Create employer profile | Employer only |
| `/api/v1/employers/{uid}` | GET | Get employer profile | Yes (self) |
| `/api/v1/employers/{uid}/verify` | POST | Submit verification | Yes (self) |
| `/api/v1/employers/{uid}/approve` | POST | Approve employer | Admin only |
| `/api/v1/employers/{uid}/reject` | POST | Reject employer | Admin only |

---

### 6. Testing Strategy

#### **Unit Tests**
- Google profile validation
- Role-based access checks
- Data validation functions
- Age calculation

#### **Integration Tests**
- Complete registration flow (candidate)
- Complete registration flow (employer)
- Google sign-in → profile creation
- Firestore rule enforcement
- Account suspension blocking

#### **API Tests**
- Authentication endpoints
- User profile CRUD
- Authorization enforcement
- Error handling

#### **Security Tests**
- Unauthorized access prevention
- Self-promotion prevention
- Data isolation between users
- Admin-only operation protection

#### **Test Accounts**
```
Candidate Test: candidate@gmail.com
Employer Test: employer@gmail.com
Admin Test: mdzakriya100@gmail.com
Reviewer Test: reviewer@gmail.com
```

---

### 7. Files to Create/Modify

#### New Files
- `auth-service.mjs` - Authentication utilities
- `registration-flow.js` - Candidate/employer registration UI
- `firestore-enhanced.rules` - Enhanced security rules
- `api-endpoints.mjs` - Backend API implementations
- `test-auth-flow.mjs` - Comprehensive auth tests

#### Modified Files
- `firebase-login.js` - Enhance session management
- `firestore.rules` - Add RBAC and permissions
- `index.html` - Add registration form UI
- `register.js` - Implement registration flows
- `register.css` - Styling for registration
- `test.mjs` - Add auth/registration tests

---

## PHASE 2 ACCEPTANCE CRITERIA

### Authentication ✅
- [ ] Google Sign-In works with popup
- [ ] Email verification enforced
- [ ] One Tap Sign-In offered on homepage
- [ ] Session persists across page reloads
- [ ] Session expires after inactivity
- [ ] Logout clears all data

### Registration Flows ✅
- [ ] Candidate registration: Google → profile complete → dashboard
- [ ] Employer registration: Google → business details → awaiting approval
- [ ] Age validation enforces ≥18
- [ ] Mobile number validation (10 digits, starts with 6-9)
- [ ] Duplicate account prevention
- [ ] Error messages clear and actionable

### Account Management ✅
- [ ] Account suspension blocks login and data access
- [ ] Account deletion removes candidate from search
- [ ] Admin can suspend/delete via API
- [ ] Audit logs record all account changes
- [ ] Suspended accounts cannot post jobs (employers)

### Data Security ✅
- [ ] Candidates cannot see other candidate profiles
- [ ] Employers cannot see other employer data
- [ ] Admins can view all data (with logging)
- [ ] Firestore rules enforce all constraints
- [ ] No PII leaked in error messages

### UI/UX ✅
- [ ] Registration forms match Mokha design
- [ ] Mobile-responsive registration
- [ ] Clear loading states
- [ ] Success notifications
- [ ] Error recovery instructions
- [ ] Keyboard navigation works

### Testing ✅
- [ ] All registration flows tested with real Google accounts
- [ ] Security tests verify access control
- [ ] 10+ test scenarios covered
- [ ] CI/CD tests pass
- [ ] No console errors or warnings

---

## PHASE 2 TIMELINE ESTIMATE

| Task | Duration | Dependencies |
|------|----------|---|
| Enhance Firestore rules | 2-3 hours | Phase 1 complete |
| Create user data models | 2-3 hours | Firebase design |
| Implement auth APIs | 4-6 hours | Models defined |
| Build registration UIs | 6-8 hours | Design system ready |
| Add security rules enforcement | 3-4 hours | Models & rules ready |
| Integration testing | 6-8 hours | Implementation done |
| Security testing | 4-6 hours | Integration tests pass |
| Documentation | 2-3 hours | All implementation done |
| **Total** | **29-41 hours** | **~1 week** |

---

## PHASE 2 BLOCKERS & DEPENDENCIES

### Must Complete Before Phase 2
- ✅ Phase 1 (foundation, design system, build pipeline)
- ✅ Google Cloud OAuth configuration
- ✅ Firebase project setup (mokha-b4646)
- ✅ GitHub repository access

### Phase 2 → Phase 3 Dependencies
- Candidate profiles fully functional
- Employer verification workflow ready
- Auth & registration 100% tested
- Firestore rules deployed and verified

---

## NEXT STEPS

1. **Approve Phase 2 scope** (you are here)
2. **Begin implementation** (candidate registration flow)
3. **Build employer registration** (parallel)
4. **Enhance Firestore rules** (security-critical)
5. **Implement account management** (suspension, deletion)
6. **Write comprehensive tests** (auth, registration, security)
7. **Deploy to staging** (Firebase preview)
8. **User acceptance testing** (with test accounts)
9. **Phase 2 sign-off** → Ready for Phase 3

---

## QUESTIONS FOR YOU

Before we start implementation:

1. **Age limits:** Keep 18-23 restriction, or extend to 18-65 for candidates?
2. **Employer verification:** Admin approval before posting? (Already implemented)
3. **Resume uploads:** When in Phase 2 or Phase 3?
4. **Mobile verification:** OTP verification or just validation? (Phase 2 or later?)
5. **Data retention:** Delete candidate data after 2 years? (Legal requirement)

---

**Status:** Ready for Implementation  
**Next Phase:** Begin candidate registration flow implementation

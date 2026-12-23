# PHASE 2: API Specification
## Identity, Registration & Account Security Endpoints

**Version:** 1.0  
**Last Updated:** 2026-12-21  
**Base URL:** `https://mokha.web.app/api/v1`

---

## Authentication Endpoints

### POST `/auth/register`
Create new candidate or employer account after Google Sign-In.

**Request:**
```json
{
  "role": "candidate",
  "googleProfile": {
    "uid": "firebase-uid",
    "email": "user@example.com",
    "displayName": "John Doe",
    "photoURL": "https://..."
  }
}
```

**Response (200 OK):**
```json
{
  "success": true,
  "uid": "firebase-uid",
  "role": "candidate",
  "message": "Account created. Please complete your profile."
}
```

**Response (400 Bad Request):**
```json
{
  "success": false,
  "error": "Invalid Google profile"
}
```

**Auth Required:** No (uses Google ID token)  
**Rate Limit:** 10/hour per IP

---

### POST `/auth/session`
Get current user session and role information.

**Request:**
```json
{}
```

**Response (200 OK):**
```json
{
  "authenticated": true,
  "uid": "firebase-uid",
  "email": "user@example.com",
  "role": "candidate",
  "status": "active",
  "registrationStatus": {
    "complete": true,
    "step": "profile_complete"
  }
}
```

**Response (401 Unauthorized):**
```json
{
  "authenticated": false,
  "message": "No active session"
}
```

**Auth Required:** Yes  
**Rate Limit:** 100/hour

---

### POST `/auth/logout`
Revoke current session.

**Request:**
```json
{}
```

**Response (200 OK):**
```json
{
  "success": true,
  "message": "Logged out successfully"
}
```

**Auth Required:** Yes  
**Rate Limit:** 10/hour

---

### POST `/auth/mobile-otp`
Generate OTP for mobile number verification.

**Request:**
```json
{
  "mobileNumber": "9876543210"
}
```

**Response (200 OK):**
```json
{
  "success": true,
  "message": "OTP sent to your mobile",
  "expiresIn": 600,
  "attemptsRemaining": 3
}
```

**Response (400 Bad Request):**
```json
{
  "success": false,
  "error": "Invalid mobile number format"
}
```

**Response (429 Too Many Requests):**
```json
{
  "success": false,
  "error": "Too many OTP requests. Try again in 5 minutes."
}
```

**Auth Required:** Yes  
**Rate Limit:** 3/hour per mobile number

---

### POST `/auth/verify-otp`
Verify OTP and confirm mobile number.

**Request:**
```json
{
  "otp": "123456"
}
```

**Response (200 OK):**
```json
{
  "success": true,
  "message": "Mobile number verified",
  "mobileVerified": true
}
```

**Response (400 Bad Request):**
```json
{
  "success": false,
  "error": "Invalid OTP",
  "attemptsRemaining": 2
}
```

**Response (429 Too Many Requests):**
```json
{
  "success": false,
  "error": "Maximum OTP attempts exceeded"
}
```

**Auth Required:** Yes  
**Rate Limit:** 5/attempt, 10/hour

---

## User Management Endpoints

### GET `/users/{uid}`
Get user profile information.

**Response (200 OK):**
```json
{
  "uid": "firebase-uid",
  "email": "user@example.com",
  "displayName": "John Doe",
  "photoUrl": "https://...",
  "role": "candidate",
  "status": "active",
  "createdAt": "2026-12-21T10:00:00Z",
  "lastLoginAt": "2026-12-21T15:30:00Z",
  "loginCount": 5
}
```

**Response (401 Unauthorized):**
```json
{
  "error": "Authentication required"
}
```

**Response (403 Forbidden):**
```json
{
  "error": "Cannot access other user's profile"
}
```

**Auth Required:** Yes  
**Rate Limit:** 100/hour

---

### PUT `/users/{uid}`
Update user profile (self only).

**Request:**
```json
{
  "displayName": "John Updated",
  "metadata": {
    "lastActivity": "2026-12-21T16:00:00Z"
  }
}
```

**Response (200 OK):**
```json
{
  "success": true,
  "message": "Profile updated",
  "user": { ... }
}
```

**Auth Required:** Yes (self only)  
**Rate Limit:** 20/hour

---

### GET `/users/{uid}/activity`
Get user activity logs (audit trail).

**Query Parameters:**
- `limit`: 10-100 (default: 50)
- `offset`: 0-10000 (default: 0)

**Response (200 OK):**
```json
{
  "total": 150,
  "limit": 50,
  "offset": 0,
  "logs": [
    {
      "id": "log-id",
      "action": "account_created",
      "resourceType": "users",
      "timestamp": "2026-12-21T10:00:00Z",
      "status": "success"
    },
    {
      "id": "log-id-2",
      "action": "profile_updated",
      "resourceType": "candidates",
      "timestamp": "2026-12-21T10:30:00Z",
      "status": "success"
    }
  ]
}
```

**Auth Required:** Yes (self or admin)  
**Rate Limit:** 100/hour

---

### POST `/users/{uid}/suspend` (Admin Only)
Suspend a user account.

**Request:**
```json
{
  "reason": "Fraudulent activity detected"
}
```

**Response (200 OK):**
```json
{
  "success": true,
  "message": "User account suspended",
  "status": "suspended"
}
```

**Response (403 Forbidden):**
```json
{
  "error": "Admin access required"
}
```

**Auth Required:** Yes (admin only)  
**Rate Limit:** 10/hour

---

### POST `/users/{uid}/reactivate` (Admin Only)
Reactivate a suspended account.

**Request:**
```json
{}
```

**Response (200 OK):**
```json
{
  "success": true,
  "message": "User account reactivated",
  "status": "active"
}
```

**Auth Required:** Yes (admin only)  
**Rate Limit:** 10/hour

---

### POST `/users/{uid}/delete`
Request account deletion (self).

**Request:**
```json
{
  "deleteType": "soft"
}
```

**Response (200 OK):**
```json
{
  "success": true,
  "message": "Account deletion requested. Data retained for 90 days."
}
```

**Auth Required:** Yes (self only)  
**Rate Limit:** 1/week per user

---

## Candidate Registration Endpoints

### POST `/candidates/{uid}`
Create candidate profile.

**Request:**
```json
{
  "fullName": "John Doe",
  "mobileNumber": "9876543210",
  "dateOfBirth": "2000-01-15",
  "currentCity": "Nellore",
  "preferredLocality": "City Center",
  "education": {
    "institutionName": "JNTUA",
    "degree": "B.Tech",
    "year": 2024
  },
  "skills": ["Java", "Python", "React"],
  "experience": "Fresher",
  "bio": "Passionate developer"
}
```

**Response (201 Created):**
```json
{
  "success": true,
  "uid": "firebase-uid",
  "message": "Candidate profile created"
}
```

**Response (400 Bad Request):**
```json
{
  "success": false,
  "error": "Date of birth must be at least 18 years old"
}
```

**Auth Required:** Yes (candidate only)  
**Rate Limit:** 1/account

---

### GET `/candidates/{uid}`
Get candidate profile.

**Response (200 OK):**
```json
{
  "userId": "firebase-uid",
  "fullName": "John Doe",
  "email": "john@example.com",
  "mobileNumber": "9876543210",
  "mobileVerified": true,
  "dateOfBirth": "2000-01-15",
  "currentCity": "Nellore",
  "skills": ["Java", "Python", "React"],
  "experience": "Fresher",
  "status": "complete"
}
```

**Auth Required:** Yes  
**Rate Limit:** 100/hour

---

### PUT `/candidates/{uid}`
Update candidate profile.

**Request:**
```json
{
  "skills": ["Java", "Python", "React", "Node.js"],
  "availability": {
    "minDaysPerWeek": 3,
    "maxDaysPerWeek": 5
  }
}
```

**Response (200 OK):**
```json
{
  "success": true,
  "message": "Profile updated"
}
```

**Auth Required:** Yes (self only)  
**Rate Limit:** 50/hour

---

### POST `/candidates/{uid}/resume`
Upload resume file.

**Request:** (multipart/form-data)
```
file: <PDF file, max 10MB>
```

**Response (200 OK):**
```json
{
  "success": true,
  "fileId": "resume-file-id",
  "fileName": "resume.pdf",
  "fileSize": 245132,
  "uploadedAt": "2026-12-21T10:30:00Z"
}
```

**Response (400 Bad Request):**
```json
{
  "success": false,
  "error": "File must be PDF format, max 10MB"
}
```

**Auth Required:** Yes (self only)  
**Rate Limit:** 10/hour

---

## Employer Registration Endpoints

### POST `/employers/{uid}`
Create employer profile.

**Request:**
```json
{
  "businessName": "TechCorp India",
  "businessType": "pvt_ltd",
  "registeredAddress": "123 Business St",
  "branchCity": "Hyderabad",
  "branchArea": "HITEC City",
  "contactPersonName": "Manager Name",
  "mobileNumber": "9876543210",
  "companyWebsite": "https://techcorp.com"
}
```

**Response (201 Created):**
```json
{
  "success": true,
  "uid": "firebase-uid",
  "verificationStatus": "pending",
  "message": "Profile created. Please submit for verification."
}
```

**Auth Required:** Yes (employer only)  
**Rate Limit:** 1/account

---

### GET `/employers/{uid}`
Get employer profile.

**Response (200 OK):**
```json
{
  "userId": "firebase-uid",
  "businessName": "TechCorp India",
  "businessType": "pvt_ltd",
  "branchCity": "Hyderabad",
  "verificationStatus": "under_review",
  "createdAt": "2026-12-21T10:00:00Z"
}
```

**Auth Required:** Yes  
**Rate Limit:** 100/hour

---

### PUT `/employers/{uid}`
Update employer profile.

**Request:**
```json
{
  "companyWebsite": "https://newtechcorp.com",
  "contactPersonName": "New Manager"
}
```

**Response (200 OK):**
```json
{
  "success": true,
  "message": "Profile updated"
}
```

**Auth Required:** Yes (self or admin)  
**Rate Limit:** 20/hour

---

### POST `/employers/{uid}/submit-verification`
Submit employer for admin verification.

**Request:**
```json
{
  "documentUrls": [
    "https://storage/doc1.pdf",
    "https://storage/doc2.pdf"
  ]
}
```

**Response (200 OK):**
```json
{
  "success": true,
  "message": "Submitted for verification. Review within 48 hours.",
  "verificationStatus": "under_review"
}
```

**Auth Required:** Yes (self only)  
**Rate Limit:** 1/week per employer

---

## Admin Endpoints

### POST `/admin/employers/{uid}/approve`
Approve employer for posting jobs.

**Request:**
```json
{
  "approvalReason": "Documents verified"
}
```

**Response (200 OK):**
```json
{
  "success": true,
  "message": "Employer approved",
  "verificationStatus": "verified"
}
```

**Auth Required:** Yes (admin only)  
**Rate Limit:** 100/hour

---

### POST `/admin/employers/{uid}/reject`
Reject employer application.

**Request:**
```json
{
  "rejectionReason": "Business registration documents invalid"
}
```

**Response (200 OK):**
```json
{
  "success": true,
  "message": "Employer rejected",
  "verificationStatus": "rejected"
}
```

**Auth Required:** Yes (admin only)  
**Rate Limit:** 100/hour

---

## Error Response Format

All endpoints return consistent error format:

```json
{
  "success": false,
  "error": "Error message",
  "errorCode": "INVALID_REQUEST",
  "timestamp": "2026-12-21T10:00:00Z"
}
```

### Common Error Codes
- `INVALID_REQUEST` - Malformed request
- `UNAUTHORIZED` - Missing authentication
- `FORBIDDEN` - Insufficient permissions
- `NOT_FOUND` - Resource not found
- `CONFLICT` - Resource already exists
- `RATE_LIMITED` - Too many requests
- `INTERNAL_ERROR` - Server error

---

## Authentication Header

All authenticated requests must include:

```
Authorization: Bearer <Firebase-ID-Token>
```

The Firebase ID token must be obtained from Google Sign-In and passed in every request.

---

## Rate Limiting

Rate limits are enforced per:
- IP address (for public endpoints)
- User ID (for authenticated endpoints)
- Mobile number (for OTP endpoints)

**Rate Limit Headers:**
```
X-RateLimit-Limit: 100
X-RateLimit-Remaining: 95
X-RateLimit-Reset: 1703162400
```

---

## Security Requirements

1. **HTTPS Only** - All endpoints require HTTPS
2. **CORS** - Only from mokha.web.app origin
3. **Input Validation** - All inputs validated server-side
4. **Rate Limiting** - Prevents brute force and DoS
5. **Audit Logging** - All sensitive actions logged
6. **Email Verification** - Required for all users
7. **Mobile Verification** - OTP-based verification

---

## Implementation Notes

- All timestamps in UTC (ISO 8601 format)
- All responses include `success` boolean
- Errors never expose internal details
- PII fields masked in error messages
- All operations logged for audit trail
- Transactions used for multi-step operations


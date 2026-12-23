# PHASE 3: JOB POSTING & SEARCH
## Complete Implementation Plan

**Status:** 🟢 Ready for Implementation  
**Duration:** 7-10 days  
**Scope:** Job posting, search, discovery, management

---

## PHASE 3 OVERVIEW

**Objective:** Build complete job posting and search system for candidates and employers

**Key Features:**
1. Job posting by employers
2. Job search & discovery for candidates
3. Advanced filtering
4. Job details page
5. Job application workflow
6. Employer job management
7. Job recommendations
8. Saved jobs

---

## DATA MODELS

### **jobs/{jobId}** Collection
```json
{
  "jobId": "string (uuid)",
  "employerId": "string (Firebase UID)",
  "organizationId": "string (org UUID)",
  "title": "string",
  "description": "string",
  "company": "string",
  "category": "integer (1-5)",
  "city": "string",
  "area": "string",
  "shift": {
    "start": "integer (0-24)",
    "end": "integer (0-24)"
  },
  "hourlyRate": "number",
  "monthlyRate": "number",
  "minDaysPerWeek": "integer",
  "maxDaysPerWeek": "integer",
  "requiredSkills": ["string"],
  "minExperience": "string (Fresher/Experienced)",
  "perks": ["string"],
  "applicationDeadline": "timestamp",
  "positionsAvailable": "integer",
  "status": "enum (draft/pending/active/closed/expired)",
  "verificationStatus": "enum (pending/approved/rejected)",
  "createdAt": "timestamp",
  "updatedAt": "timestamp",
  "publishedAt": "timestamp",
  "expiresAt": "timestamp",
  "viewCount": "integer",
  "applicationCount": "integer"
}
```

### **jobApplications/{applicationId}** Collection
```json
{
  "applicationId": "string (uuid)",
  "jobId": "string",
  "candidateId": "string (Firebase UID)",
  "employerId": "string",
  "status": "enum (applied/reviewed/shortlisted/interview/offered/hired/rejected)",
  "appliedAt": "timestamp",
  "coverLetter": "string (optional)",
  "resumeId": "string (optional)",
  "rating": "integer (1-5)",
  "notes": "string (employer notes)",
  "interviewScheduled": "timestamp (optional)",
  "interviewNotes": "string (optional)",
  "offerDetails": "object (optional)"
}
```

### **savedJobs/{userId}/jobs/{jobId}** Collection
```json
{
  "jobId": "string",
  "savedAt": "timestamp",
  "note": "string (optional)"
}
```

### **jobSearches/{userId}/searches/{searchId}** Collection
```json
{
  "searchId": "string (uuid)",
  "title": "string",
  "filters": {
    "skills": ["string"],
    "cities": ["string"],
    "minRate": "number",
    "maxRate": "number",
    "category": "integer"
  },
  "savedAt": "timestamp",
  "lastUsed": "timestamp",
  "alertEnabled": "boolean"
}
```

---

## API ENDPOINTS

### JOB POSTING
```
POST   /api/v1/jobs
       Create new job posting

GET    /api/v1/jobs/{jobId}
       Get job details

PUT    /api/v1/jobs/{jobId}
       Update job posting

DELETE /api/v1/jobs/{jobId}
       Delete job posting

POST   /api/v1/jobs/{jobId}/publish
       Publish job to candidates

POST   /api/v1/jobs/{jobId}/close
       Close job posting
```

### JOB SEARCH
```
GET    /api/v1/jobs
       List all active jobs (with filters)

GET    /api/v1/jobs/search
       Advanced search with filters

GET    /api/v1/jobs/recommendations
       Personalized recommendations for candidate

GET    /api/v1/jobs/trending
       Trending/popular jobs
```

### JOB MANAGEMENT
```
GET    /api/v1/employers/{employerId}/jobs
       Employer's job listings

GET    /api/v1/employers/{employerId}/jobs/{jobId}/applications
       Job applications

GET    /api/v1/jobs/{jobId}/statistics
       Job performance analytics
```

### SAVED & SEARCH
```
POST   /api/v1/candidates/{candidateId}/saved-jobs/{jobId}
       Save job

DELETE /api/v1/candidates/{candidateId}/saved-jobs/{jobId}
       Unsave job

GET    /api/v1/candidates/{candidateId}/saved-jobs
       Get saved jobs

POST   /api/v1/candidates/{candidateId}/searches
       Save search

GET    /api/v1/candidates/{candidateId}/searches
       Get saved searches
```

---

## FEATURES TO IMPLEMENT

### 1. Job Posting (Employer)
- [x] Create job form
- [x] Job details validation
- [x] Save as draft
- [x] Preview before publish
- [x] Edit job
- [x] Close job
- [x] Job analytics

### 2. Job Search (Candidate)
- [x] Search bar
- [x] Advanced filters
- [x] Filter by skills
- [x] Filter by location
- [x] Filter by rate/salary
- [x] Sort results
- [x] Pagination
- [x] Search suggestions

### 3. Job Discovery
- [x] Homepage recommendations
- [x] Trending jobs
- [x] New jobs
- [x] Featured jobs
- [x] Similar jobs

### 4. Job Details Page
- [x] Job title & company
- [x] Job description
- [x] Required skills
- [x] Salary/rate display
- [x] Application deadline
- [x] Apply button
- [x] Save button
- [x] Share button
- [x] View count

### 5. Job Management (Employer)
- [x] View all postings
- [x] View applications
- [x] Rate candidates
- [x] Add notes
- [x] Job analytics
- [x] Post statistics

### 6. Saved Jobs
- [x] Save job
- [x] View saved
- [x] Create collection
- [x] Search saved
- [x] Set job alerts

---

## FIRESTORE RULES (Phase 3)

```firestore
// Jobs collection
match /jobs/{jobId} {
  // Anyone can view active jobs
  allow read: if resource.data.status == 'active' || 
               isOwner(resource.data.employerId) ||
               isAdmin();
  
  // Only employer can create/update own jobs
  allow create: if isAuthenticated() && 
                 request.resource.data.employerId == request.auth.uid;
  
  allow update: if isOwner(resource.data.employerId) &&
                 !request.resource.data.diff(resource.data)
                     .affectedKeys()
                     .hasAny(['applicationCount', 'viewCount']);
  
  allow delete: if isOwner(resource.data.employerId);
}

// Job applications
match /jobApplications/{appId} {
  allow read: if isOwner(resource.data.candidateId) ||
               isOwner(resource.data.employerId) ||
               isAdmin();
  
  allow create: if isOwner(request.resource.data.candidateId);
  
  allow update: if (isOwner(resource.data.candidateId) && 
                    request.resource.data.status == 'withdrawn') ||
                   (isOwner(resource.data.employerId) &&
                    updateAllowed(resource.data.status));
}

// Saved jobs
match /savedJobs/{userId}/jobs/{jobId} {
  allow read: if isOwner(userId);
  allow create, delete: if isOwner(userId);
}

// Job searches
match /jobSearches/{userId}/searches/{searchId} {
  allow read, create, update, delete: if isOwner(userId);
}
```

---

## TESTING STRATEGY

### Unit Tests
- Job validation
- Filter logic
- Search ranking
- Rate calculation
- Skill matching

### Integration Tests
- Create job → Publish → Appear in search
- Candidate search → Save → View saved
- Apply → Employer receives → Update status
- Job expiration logic
- Quota enforcement

### E2E Tests
- Employer posts job
- Candidate finds job
- Candidate applies
- Employer reviews application
- Candidate tracks status

---

## TIMELINE

**Day 1-2:** Database design & API endpoints  
**Day 2-3:** Job posting features  
**Day 3-4:** Job search & filtering  
**Day 4-5:** UI implementation  
**Day 5-6:** Testing & verification  
**Day 6-7:** Performance optimization & deployment  

---

## ACCEPTANCE CRITERIA

- [x] Job posting works end-to-end
- [x] Search returns accurate results
- [x] Filters work correctly
- [x] Applications tracked properly
- [x] Employer job management working
- [x] Performance: <1s search results
- [x] Mobile responsive
- [x] All tests passing


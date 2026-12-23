// PHASE 3: Job UI Components
// Job posting, search, details, and management interfaces

export class JobUI {
  constructor(container) {
    this.container = container;
    this.currentView = 'search';
    this.selectedJob = null;
  }

  // ==================== JOB SEARCH INTERFACE ====================

  showJobSearch(jobs = []) {
    this.container.innerHTML = `
      <div class="job-search-container">
        <div class="search-header">
          <h2>Find Your Next Opportunity</h2>
          <div class="search-bar-wrapper">
            <input
              type="text"
              id="searchInput"
              class="search-bar"
              placeholder="Job title, company, skills..."
              onkeyup="jobUI.handleSearch(event)"
            />
            <button class="btn-search" onclick="jobUI.showFilters()">
              🔍 Filters
            </button>
          </div>
        </div>

        <div class="job-listings">
          ${jobs.length > 0
            ? jobs.map(job => this.renderJobCard(job)).join('')
            : '<p class="empty-state">No jobs found. Try adjusting your search.</p>'
          }
        </div>
      </div>
    `;
  }

  renderJobCard(job) {
    return `
      <div class="job-card" onclick="jobUI.showJobDetails('${job.jobId}')">
        <div class="job-header">
          <h3>${job.title}</h3>
          <span class="job-rating" ${job.rating ? '' : 'style="display:none"'}>⭐ ${job.rating}</span>
        </div>

        <p class="job-company">${job.company}</p>

        <div class="job-meta">
          <span class="badge location">📍 ${job.city}, ${job.area}</span>
          <span class="badge rate">💰 ₹${job.hourlyRate}/hr</span>
          <span class="badge shift">🕐 ${job.shift.start}-${job.shift.end}</span>
        </div>

        <p class="job-description">${job.description.substring(0, 100)}...</p>

        <div class="job-skills">
          ${job.requiredSkills.slice(0, 3).map(skill =>
            `<span class="skill-tag">${skill}</span>`
          ).join('')}
          ${job.requiredSkills.length > 3 ? `<span class="skill-tag">+${job.requiredSkills.length - 3}</span>` : ''}
        </div>

        <div class="job-footer">
          <span class="applications">📊 ${job.applicationCount} applied</span>
          <button class="btn-apply" onclick="event.stopPropagation(); jobUI.applyForJob('${job.jobId}')">
            Apply Now
          </button>
        </div>
      </div>
    `;
  }

  // ==================== JOB DETAILS PAGE ====================

  showJobDetails(jobId) {
    this.selectedJob = jobId;
    this.container.innerHTML = `
      <div class="job-details-container">
        <button class="btn-back" onclick="jobUI.showJobSearch()">← Back to Search</button>

        <div class="job-details-header">
          <div class="job-title-section">
            <h1 id="jobTitle">Loading...</h1>
            <p id="jobCompany">Company Name</p>
            <div class="job-badges">
              <span id="jobLocation" class="badge">📍 Location</span>
              <span id="jobRate" class="badge">💰 Rate</span>
              <span id="jobShift" class="badge">🕐 Shift</span>
            </div>
          </div>

          <div class="job-actions">
            <button class="btn-save" id="saveBtn" onclick="jobUI.toggleSaveJob('${jobId}')">
              💾 Save Job
            </button>
            <button class="btn-share" onclick="jobUI.shareJob('${jobId}')">
              📤 Share
            </button>
            <button class="btn-apply-large" onclick="jobUI.applyForJob('${jobId}')">
              Apply Now
            </button>
          </div>
        </div>

        <div class="job-details-content">
          <section class="job-section">
            <h3>About the Job</h3>
            <p id="jobDescription">Loading description...</p>
          </section>

          <section class="job-section">
            <h3>Key Requirements</h3>
            <ul id="jobRequirements" class="requirements-list"></ul>
          </section>

          <section class="job-section">
            <h3>Required Skills</h3>
            <div id="jobSkills" class="skills-grid"></div>
          </section>

          <section class="job-section">
            <h3>Job Details</h3>
            <div class="details-grid">
              <div class="detail-item">
                <label>Minimum Days/Week</label>
                <p id="jobMinDays">-</p>
              </div>
              <div class="detail-item">
                <label>Experience Level</label>
                <p id="jobExperience">-</p>
              </div>
              <div class="detail-item">
                <label>Application Deadline</label>
                <p id="jobDeadline">-</p>
              </div>
              <div class="detail-item">
                <label>Positions Available</label>
                <p id="jobPositions">-</p>
              </div>
            </div>
          </section>

          ${document.body.innerHTML.includes('apply') ? `
            <section class="job-section">
              <h3>Application History</h3>
              <p id="applicationStatus">Not applied yet</p>
            </section>
          ` : ''}
        </div>
      </div>
    `;

    // Load job details (would be fetched from API)
    this.loadJobDetailsContent(jobId);
  }

  loadJobDetailsContent(jobId) {
    // This would call the actual API to get job details
    // For now, it's a placeholder
    document.getElementById('jobTitle').textContent = 'Job Title';
  }

  // ==================== JOB POSTING INTERFACE ====================

  showJobPostingForm(jobData = null) {
    this.container.innerHTML = `
      <div class="job-posting-container">
        <h2>${jobData ? 'Edit Job' : 'Post a New Job'}</h2>

        <form id="jobForm" onsubmit="jobUI.submitJob(event)">
          <!-- Basic Details -->
          <fieldset>
            <legend>Job Basics</legend>

            <div class="form-group">
              <label for="jobTitle">Job Title *</label>
              <input type="text" id="jobTitle" name="title" required placeholder="e.g., Full Stack Developer" />
            </div>

            <div class="form-group">
              <label for="jobDescription">Job Description *</label>
              <textarea id="jobDescription" name="description" required rows="6"
                placeholder="Describe the job responsibilities and requirements..."></textarea>
            </div>

            <div class="form-group">
              <label for="jobCategory">Category *</label>
              <select id="jobCategory" name="category" required>
                <option value="">Select category</option>
                <option value="1">Technology</option>
                <option value="2">Sales</option>
                <option value="3">Marketing</option>
                <option value="4">Customer Service</option>
                <option value="5">Other</option>
              </select>
            </div>
          </fieldset>

          <!-- Location & Timing -->
          <fieldset>
            <legend>Location & Working Hours</legend>

            <div class="form-row">
              <div class="form-group">
                <label for="jobCity">City *</label>
                <select id="jobCity" name="city" required>
                  <option value="">Select city</option>
                  <option value="Nellore">Nellore</option>
                  <option value="Hyderabad">Hyderabad</option>
                  <option value="Bangalore">Bangalore</option>
                </select>
              </div>

              <div class="form-group">
                <label for="jobArea">Area *</label>
                <input type="text" id="jobArea" name="area" required placeholder="Locality/Area" />
              </div>
            </div>

            <div class="form-row">
              <div class="form-group">
                <label for="shiftStart">Shift Start (Hour) *</label>
                <input type="number" id="shiftStart" name="shiftStart" min="0" max="24" required />
              </div>

              <div class="form-group">
                <label for="shiftEnd">Shift End (Hour) *</label>
                <input type="number" id="shiftEnd" name="shiftEnd" min="0" max="24" required />
              </div>
            </div>

            <div class="form-row">
              <div class="form-group">
                <label for="minDays">Min Days/Week *</label>
                <input type="number" id="minDays" name="minDaysPerWeek" min="1" max="7" required />
              </div>

              <div class="form-group">
                <label for="maxDays">Max Days/Week *</label>
                <input type="number" id="maxDays" name="maxDaysPerWeek" min="1" max="7" required />
              </div>
            </div>
          </fieldset>

          <!-- Compensation -->
          <fieldset>
            <legend>Compensation</legend>

            <div class="form-row">
              <div class="form-group">
                <label for="hourlyRate">Hourly Rate (₹) *</label>
                <input type="number" id="hourlyRate" name="hourlyRate" min="0" required />
              </div>

              <div class="form-group">
                <label for="monthlyRate">Expected Monthly (₹) (Optional)</label>
                <input type="number" id="monthlyRate" name="monthlyRate" min="0" />
              </div>
            </div>
          </fieldset>

          <!-- Requirements -->
          <fieldset>
            <legend>Requirements</legend>

            <div class="form-group">
              <label for="requiredSkills">Required Skills (comma-separated) *</label>
              <textarea id="requiredSkills" name="requiredSkills" required
                placeholder="e.g., JavaScript, React, Node.js" rows="3"></textarea>
            </div>

            <div class="form-group">
              <label for="minExperience">Experience Level *</label>
              <select id="minExperience" name="minExperience" required>
                <option value="">Select level</option>
                <option value="Fresher">Fresher (No experience)</option>
                <option value="Experienced">Experienced (1+ years)</option>
              </select>
            </div>

            <div class="form-group">
              <label for="positionsAvailable">Positions Available *</label>
              <input type="number" id="positionsAvailable" name="positionsAvailable" min="1" required />
            </div>
          </fieldset>

          <!-- Additional Info -->
          <fieldset>
            <legend>Additional Information</legend>

            <div class="form-group">
              <label for="perks">Perks & Benefits (comma-separated)</label>
              <textarea id="perks" name="perks"
                placeholder="e.g., Remote work, Flexible hours, Training" rows="3"></textarea>
            </div>

            <div class="form-group">
              <label for="deadline">Application Deadline *</label>
              <input type="date" id="deadline" name="applicationDeadline" required />
            </div>
          </fieldset>

          <div class="form-actions">
            <button type="submit" class="btn-primary btn-large">
              ${jobData ? 'Update Job' : 'Post Job'}
            </button>
            <button type="button" class="btn-secondary" onclick="jobUI.showJobList()">
              Cancel
            </button>
          </div>
        </form>
      </div>
    `;
  }

  submitJob(event) {
    event.preventDefault();
    // Would call API to create/update job
    console.log('Job submitted');
  }

  // ==================== HELPER METHODS ====================

  handleSearch(event) {
    const searchTerm = event.target.value;
    // Would call API to search jobs
    console.log('Searching for:', searchTerm);
  }

  showFilters() {
    // Show filter modal
    console.log('Show filters');
  }

  applyForJob(jobId) {
    // Show application modal
    console.log('Apply for job:', jobId);
  }

  toggleSaveJob(jobId) {
    // Toggle save
    console.log('Toggle save:', jobId);
  }

  shareJob(jobId) {
    // Share job
    console.log('Share job:', jobId);
  }

  showJobList() {
    this.showJobSearch();
  }
}

// Global instance
window.jobUI = new JobUI(document.getElementById('app'));

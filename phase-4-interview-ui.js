// PHASE 4: Interview & Hiring UI Components
// Interview scheduling, feedback, and offer management

export class InterviewUI {
  constructor(container) {
    this.container = container;
    this.currentView = 'pipeline';
    this.selectedInterview = null;
    this.selectedOffer = null;
  }

  // ==================== HIRING PIPELINE VIEW ====================

  showHiringPipeline(pipelineData) {
    this.container.innerHTML = `
      <div class="hiring-container">
        <div class="pipeline-header">
          <h2>Hiring Pipeline</h2>
          <p>Track candidates through your hiring process</p>
        </div>

        <div class="pipeline-overview">
          <div class="pipeline-stage">
            <div class="stage-title">Applied</div>
            <div class="stage-count">${pipelineData.pipeline.applied}</div>
            <div class="stage-bar" style="width: ${(pipelineData.pipeline.applied / pipelineData.pipeline.total * 100)}%"></div>
          </div>

          <div class="pipeline-arrow">→</div>

          <div class="pipeline-stage">
            <div class="stage-title">Reviewed</div>
            <div class="stage-count">${pipelineData.pipeline.reviewed}</div>
            <div class="stage-bar" style="width: ${(pipelineData.pipeline.reviewed / pipelineData.pipeline.total * 100)}%"></div>
          </div>

          <div class="pipeline-arrow">→</div>

          <div class="pipeline-stage">
            <div class="stage-title">Shortlisted</div>
            <div class="stage-count">${pipelineData.pipeline.shortlisted}</div>
            <div class="stage-bar" style="width: ${(pipelineData.pipeline.shortlisted / pipelineData.pipeline.total * 100)}%"></div>
          </div>

          <div class="pipeline-arrow">→</div>

          <div class="pipeline-stage">
            <div class="stage-title">Interview</div>
            <div class="stage-count">${pipelineData.pipeline.interview}</div>
            <div class="stage-bar" style="width: ${(pipelineData.pipeline.interview / pipelineData.pipeline.total * 100)}%"></div>
          </div>

          <div class="pipeline-arrow">→</div>

          <div class="pipeline-stage">
            <div class="stage-title">Offered</div>
            <div class="stage-count">${pipelineData.pipeline.offered}</div>
            <div class="stage-bar" style="width: ${(pipelineData.pipeline.offered / pipelineData.pipeline.total * 100)}%"></div>
          </div>

          <div class="pipeline-arrow">→</div>

          <div class="pipeline-stage highlight">
            <div class="stage-title">Hired</div>
            <div class="stage-count">${pipelineData.pipeline.hired}</div>
            <div class="stage-bar" style="width: ${(pipelineData.pipeline.hired / pipelineData.pipeline.total * 100)}%"></div>
          </div>
        </div>

        <div class="conversion-metrics">
          <h3>Conversion Rates</h3>
          <div class="metrics-grid">
            <div class="metric">
              <span class="metric-label">Applied → Reviewed</span>
              <span class="metric-value">${pipelineData.conversionRates.reviewRate}</span>
            </div>
            <div class="metric">
              <span class="metric-label">Reviewed → Shortlisted</span>
              <span class="metric-value">${pipelineData.conversionRates.shortlistRate}</span>
            </div>
            <div class="metric">
              <span class="metric-label">Shortlisted → Interview</span>
              <span class="metric-value">${pipelineData.conversionRates.interviewRate}</span>
            </div>
            <div class="metric">
              <span class="metric-label">Interview → Offer</span>
              <span class="metric-value">${pipelineData.conversionRates.offerRate}</span>
            </div>
            <div class="metric">
              <span class="metric-label">Offer → Hired</span>
              <span class="metric-value">${pipelineData.conversionRates.hireRate}</span>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  // ==================== INTERVIEW SCHEDULING ====================

  showScheduleInterviewForm(applicationId, candidateInfo) {
    this.container.innerHTML = `
      <div class="interview-container">
        <div class="interview-header">
          <h2>Schedule Interview</h2>
          <p>Candidate: ${candidateInfo.name || 'Unknown'}</p>
        </div>

        <form id="interviewForm" onsubmit="interviewUI.submitScheduleInterview(event)">
          <div class="form-section">
            <h3>Interview Details</h3>

            <div class="form-group">
              <label for="interviewType">Interview Type *</label>
              <select id="interviewType" name="type" required>
                <option value="">Select type</option>
                <option value="technical">Technical</option>
                <option value="hr">HR/Cultural Fit</option>
                <option value="final">Final Round</option>
                <option value="other">Other</option>
              </select>
            </div>

            <div class="form-row">
              <div class="form-group">
                <label for="interviewRound">Round Number *</label>
                <input type="number" id="interviewRound" name="round" min="1" max="10" value="1" required />
              </div>

              <div class="form-group">
                <label for="interviewDuration">Duration (minutes) *</label>
                <input type="number" id="interviewDuration" name="duration" min="15" max="300" value="60" required />
              </div>
            </div>
          </div>

          <div class="form-section">
            <h3>Schedule</h3>

            <div class="form-row">
              <div class="form-group">
                <label for="interviewDate">Date *</label>
                <input type="date" id="interviewDate" name="date" required />
              </div>

              <div class="form-group">
                <label for="interviewTime">Time *</label>
                <input type="time" id="interviewTime" name="time" required />
              </div>
            </div>
          </div>

          <div class="form-section">
            <h3>Meeting & Interviewer</h3>

            <div class="form-group">
              <label for="interviewerName">Interviewer Name</label>
              <input type="text" id="interviewerName" name="interviewerName" placeholder="e.g., John Smith" />
            </div>

            <div class="form-group">
              <label for="meetingLink">Meeting Link (Optional)</label>
              <input type="url" id="meetingLink" name="meetingLink" placeholder="https://meet.google.com/..." />
            </div>

            <div class="form-group">
              <label for="location">Location</label>
              <input type="text" id="location" name="location" placeholder="Office address or 'Remote'" />
            </div>
          </div>

          <div class="form-section">
            <h3>Additional Notes</h3>

            <div class="form-group">
              <label for="interviewNotes">Notes</label>
              <textarea id="interviewNotes" name="notes" rows="4"
                placeholder="Special instructions, areas to focus on, etc."></textarea>
            </div>
          </div>

          <div class="form-actions">
            <button type="submit" class="btn-primary">Schedule Interview</button>
            <button type="button" class="btn-secondary" onclick="interviewUI.goBack()">Cancel</button>
          </div>
        </form>
      </div>
    `;
  }

  // ==================== INTERVIEW FEEDBACK ====================

  showInterviewFeedbackForm(interviewId, interviewData) {
    this.container.innerHTML = `
      <div class="interview-container">
        <div class="interview-header">
          <h2>Record Interview Feedback</h2>
          <p>${interviewData.type} Round - ${new Date(interviewData.scheduledAt).toLocaleDateString()}</p>
        </div>

        <form id="feedbackForm" onsubmit="interviewUI.submitFeedback(event)">
          <div class="form-section">
            <h3>Rating & Recommendation</h3>

            <div class="form-group">
              <label for="interviewRating">Overall Rating *</label>
              <div class="rating-input">
                <input type="radio" id="star1" name="rating" value="1" required />
                <label for="star1">⭐ Poor</label>

                <input type="radio" id="star2" name="rating" value="2" />
                <label for="star2">⭐⭐ Fair</label>

                <input type="radio" id="star3" name="rating" value="3" />
                <label for="star3">⭐⭐⭐ Good</label>

                <input type="radio" id="star4" name="rating" value="4" />
                <label for="star4">⭐⭐⭐⭐ Very Good</label>

                <input type="radio" id="star5" name="rating" value="5" />
                <label for="star5">⭐⭐⭐⭐⭐ Excellent</label>
              </div>
            </div>

            <div class="form-group">
              <label for="recommendation">Recommendation *</label>
              <select id="recommendation" name="recommendation" required>
                <option value="">Select recommendation</option>
                <option value="proceed">Proceed to Next Round</option>
                <option value="maybe">Keep in Mind / Maybe</option>
                <option value="reject">Reject</option>
              </select>
            </div>
          </div>

          <div class="form-section">
            <h3>Detailed Feedback</h3>

            <div class="form-group">
              <label for="technicalSkills">Technical Skills</label>
              <textarea id="technicalSkills" name="technicalSkills" rows="3"
                placeholder="Assess technical knowledge, problem-solving, coding ability..."></textarea>
            </div>

            <div class="form-group">
              <label for="communication">Communication & Presentation</label>
              <textarea id="communication" name="communication" rows="3"
                placeholder="Assess clarity, ability to explain, listening skills..."></textarea>
            </div>

            <div class="form-group">
              <label for="culturalFit">Cultural Fit & Soft Skills</label>
              <textarea id="culturalFit" name="culturalFit" rows="3"
                placeholder="Assess teamwork, attitude, learning potential, values alignment..."></textarea>
            </div>

            <div class="form-group">
              <label for="generalFeedback">General Feedback</label>
              <textarea id="generalFeedback" name="generalFeedback" rows="4"
                placeholder="Overall thoughts, strengths, areas for improvement..."></textarea>
            </div>
          </div>

          <div class="form-actions">
            <button type="submit" class="btn-primary">Submit Feedback</button>
            <button type="button" class="btn-secondary" onclick="interviewUI.goBack()">Cancel</button>
          </div>
        </form>
      </div>
    `;
  }

  // ==================== OFFER MANAGEMENT ====================

  showCreateOfferForm(applicationId, candidateInfo) {
    this.container.innerHTML = `
      <div class="offer-container">
        <div class="offer-header">
          <h2>Create Job Offer</h2>
          <p>Candidate: ${candidateInfo.name || 'Unknown'}</p>
        </div>

        <form id="offerForm" onsubmit="interviewUI.submitOffer(event)">
          <div class="form-section">
            <h3>Position & Salary</h3>

            <div class="form-group">
              <label for="position">Position Title *</label>
              <input type="text" id="position" name="position" required />
            </div>

            <div class="form-row">
              <div class="form-group">
                <label for="salary">Salary Amount *</label>
                <input type="number" id="salary" name="salary" min="0" step="0.01" required />
              </div>

              <div class="form-group">
                <label for="salaryType">Salary Type *</label>
                <select id="salaryType" name="salaryType" required>
                  <option value="">Select type</option>
                  <option value="hourly">Hourly</option>
                  <option value="monthly">Monthly</option>
                  <option value="annual">Annual</option>
                </select>
              </div>
            </div>
          </div>

          <div class="form-section">
            <h3>Employment Details</h3>

            <div class="form-group">
              <label for="startDate">Start Date *</label>
              <input type="date" id="startDate" name="startDate" required />
            </div>

            <div class="form-group">
              <label for="benefits">Benefits (comma-separated)</label>
              <textarea id="benefits" name="benefits" rows="3"
                placeholder="e.g., Health insurance, Remote work, Training, Flexible hours"></textarea>
            </div>
          </div>

          <div class="form-section">
            <h3>Terms & Conditions</h3>

            <div class="form-group">
              <label for="terms">Terms & Conditions</label>
              <textarea id="terms" name="terms" rows="6"
                placeholder="Employment terms, conditions, expectations..."></textarea>
            </div>
          </div>

          <div class="form-section">
            <h3>Additional Notes</h3>

            <div class="form-group">
              <label for="notes">Notes</label>
              <textarea id="notes" name="notes" rows="4"
                placeholder="Any additional information for the candidate..."></textarea>
            </div>
          </div>

          <div class="form-actions">
            <button type="submit" class="btn-primary">Create Offer</button>
            <button type="button" class="btn-secondary" onclick="interviewUI.goBack()">Cancel</button>
          </div>
        </form>
      </div>
    `;
  }

  showOfferDetails(offer) {
    this.container.innerHTML = `
      <div class="offer-container">
        <div class="offer-header">
          <h2>Job Offer</h2>
          <div class="offer-status">
            <span class="status-badge status-${offer.status}">${offer.status.toUpperCase()}</span>
          </div>
        </div>

        <div class="offer-details">
          <section class="offer-section">
            <h3>Position Details</h3>
            <div class="detail-row">
              <label>Position:</label>
              <span>${offer.position}</span>
            </div>
            <div class="detail-row">
              <label>Salary:</label>
              <span>₹${offer.salary} ${offer.salaryType}</span>
            </div>
            <div class="detail-row">
              <label>Start Date:</label>
              <span>${new Date(offer.startDate).toLocaleDateString()}</span>
            </div>
          </section>

          <section class="offer-section">
            <h3>Benefits</h3>
            <ul class="benefits-list">
              ${offer.benefits.map(b => `<li>✓ ${b}</li>`).join('')}
            </ul>
          </section>

          <section class="offer-section">
            <h3>Terms & Conditions</h3>
            <p>${offer.terms}</p>
          </section>

          ${offer.status === 'pending' ? `
            <section class="offer-actions">
              <h3>Your Response</h3>
              <div class="response-buttons">
                <button class="btn-accept" onclick="interviewUI.respondToOffer('${offer.offerId}', 'accept')">
                  ✓ Accept Offer
                </button>
                <button class="btn-negotiate" onclick="interviewUI.respondToOffer('${offer.offerId}', 'negotiate')">
                  🤝 Negotiate
                </button>
                <button class="btn-reject" onclick="interviewUI.respondToOffer('${offer.offerId}', 'reject')">
                  ✗ Reject Offer
                </button>
              </div>
              <p class="offer-expires">Offer expires: ${new Date(offer.expiresAt).toLocaleDateString()}</p>
            </section>
          ` : ''}

          <div class="form-actions">
            <button class="btn-secondary" onclick="interviewUI.goBack()">Back</button>
          </div>
        </div>
      </div>
    `;
  }

  // ==================== HELPER METHODS ====================

  submitScheduleInterview(event) {
    event.preventDefault();
    const form = document.getElementById('interviewForm');
    const formData = new FormData(form);
    const dateTime = `${formData.get('date')}T${formData.get('time')}`;

    const interviewData = {
      type: formData.get('type'),
      round: parseInt(formData.get('round')),
      duration: parseInt(formData.get('duration')),
      scheduledAt: dateTime,
      interviewerName: formData.get('interviewerName'),
      meetingLink: formData.get('meetingLink'),
      location: formData.get('location'),
      notes: formData.get('notes')
    };

    console.log('Schedule interview:', interviewData);
  }

  submitFeedback(event) {
    event.preventDefault();
    const form = document.getElementById('feedbackForm');
    const formData = new FormData(form);

    const feedback = {
      rating: parseInt(formData.get('rating')),
      recommendation: formData.get('recommendation'),
      technicalSkills: formData.get('technicalSkills'),
      communication: formData.get('communication'),
      culturalFit: formData.get('culturalFit'),
      generalFeedback: formData.get('generalFeedback')
    };

    console.log('Submit feedback:', feedback);
  }

  submitOffer(event) {
    event.preventDefault();
    const form = document.getElementById('offerForm');
    const formData = new FormData(form);

    const benefitsStr = formData.get('benefits');
    const benefits = benefitsStr ? benefitsStr.split(',').map(b => b.trim()) : [];

    const offerData = {
      position: formData.get('position'),
      salary: parseFloat(formData.get('salary')),
      salaryType: formData.get('salaryType'),
      startDate: formData.get('startDate'),
      benefits: benefits,
      terms: formData.get('terms'),
      notes: formData.get('notes')
    };

    console.log('Submit offer:', offerData);
  }

  respondToOffer(offerId, response) {
    console.log(`Respond to offer ${offerId}: ${response}`);
  }

  goBack() {
    this.showHiringPipeline({
      pipeline: { applied: 50, reviewed: 30, shortlisted: 15, interview: 8, offered: 3, hired: 2, rejected: 15, total: 50 },
      conversionRates: {
        reviewRate: '60%',
        shortlistRate: '50%',
        interviewRate: '53.3%',
        offerRate: '37.5%',
        hireRate: '66.7%'
      }
    });
  }
}

// Global instance
window.interviewUI = new InterviewUI(document.getElementById('app'));

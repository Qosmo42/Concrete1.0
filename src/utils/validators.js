/**
 * Validates registration/contact form fields.
 * @param {{ name: string, email: string, college: string, eventInterest: string }} values
 * @returns {Record<string, string>}
 */
export function validateRegistration(values) {
  const errors = {};

  if (!values.name || values.name.trim().length < 2) {
    errors.name = 'Please enter your full name (at least 2 characters).';
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!values.email || !emailRegex.test(values.email.trim())) {
    errors.email = 'Please enter a valid email address.';
  }

  if (!values.college || values.college.trim().length < 2) {
    errors.college = 'Please enter your college or organization name.';
  }

  if (!values.eventInterest) {
    errors.eventInterest = 'Please select an event track of interest.';
  }

  return errors;
}

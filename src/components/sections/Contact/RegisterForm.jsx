import { useState } from 'react';
import { CheckCircle2, AlertCircle, Send } from 'lucide-react';
import { SITE_CONFIG } from '../../../config/site';
import { EVENTS } from '../../../data/events';
import { validateRegistration } from '../../../utils/validators';
import { Button } from '../../common/Button';
import { Card } from '../../common/Card';

const INITIAL_VALUES = {
  name: '',
  email: '',
  college: '',
  eventInterest: '',
};

export function RegisterForm() {
  const [values, setValues] = useState(INITIAL_VALUES);
  const [errors, setErrors] = useState({});
  const [status, setStatus] = useState('idle'); // idle | submitting | success | error

  const handleChange = (e) => {
    const { name, value } = e.target;
    setValues((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: undefined }));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const validationErrors = validateRegistration(values);
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setStatus('submitting');
    try {
      const response = await fetch(SITE_CONFIG.apiEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(values),
      });

      if (!response.ok) throw new Error('Submission failed');
      setStatus('success');
      setValues(INITIAL_VALUES);
    } catch {
      setStatus('error');
    }
  };

  const inputClass =
    'w-full rounded-button border border-border bg-elevated px-4 py-2.5 text-sm text-text placeholder:text-text-muted/60 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30';

  return (
    <Card className="p-6 sm:p-8">
      <h3 className="font-heading text-xl font-bold text-text">Delegate Registration</h3>
      <p className="mt-1 text-sm text-text-muted">
        Reserve your seat or submit an inquiry for {SITE_CONFIG.eventName}.
      </p>

      <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
        <div>
          <label htmlFor="reg-name" className="mb-1.5 block text-xs font-medium text-text">
            Full Name
          </label>
          <input
            id="reg-name"
            name="name"
            type="text"
            value={values.name}
            onChange={handleChange}
            placeholder="e.g. Aarav Sharma"
            className={inputClass}
          />
          {errors.name && <p className="mt-1 text-xs text-red-400">{errors.name}</p>}
        </div>

        <div>
          <label htmlFor="reg-email" className="mb-1.5 block text-xs font-medium text-text">
            Email Address
          </label>
          <input
            id="reg-email"
            name="email"
            type="email"
            value={values.email}
            onChange={handleChange}
            placeholder="aarav@college.edu.in"
            className={inputClass}
          />
          {errors.email && <p className="mt-1 text-xs text-red-400">{errors.email}</p>}
        </div>

        <div>
          <label htmlFor="reg-college" className="mb-1.5 block text-xs font-medium text-text">
            College / Organization
          </label>
          <input
            id="reg-college"
            name="college"
            type="text"
            value={values.college}
            onChange={handleChange}
            placeholder="Institute Name"
            className={inputClass}
          />
          {errors.college && <p className="mt-1 text-xs text-red-400">{errors.college}</p>}
        </div>

        <div>
          <label htmlFor="reg-event" className="mb-1.5 block text-xs font-medium text-text">
            Event Interest
          </label>
          <select
            id="reg-event"
            name="eventInterest"
            value={values.eventInterest}
            onChange={handleChange}
            className={inputClass}
          >
            <option value="">Select an event or track</option>
            {EVENTS.map((ev) => (
              <option key={ev.id} value={ev.id}>
                {ev.title} ({ev.category})
              </option>
            ))}
          </select>
          {errors.eventInterest && (
            <p className="mt-1 text-xs text-red-400">{errors.eventInterest}</p>
          )}
        </div>

        <Button type="submit" size="lg" className="w-full" disabled={status === 'submitting'}>
          <Send className="h-4 w-4" aria-hidden="true" />
          {status === 'submitting' ? 'Submitting...' : 'Submit Registration'}
        </Button>

        {status === 'success' && (
          <div className="flex items-center gap-2 rounded-lg border border-secondary/40 bg-secondary/10 p-3 text-sm text-secondary">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Registration received! Check your email for confirmation details.</span>
          </div>
        )}

        {status === 'error' && (
          <div className="flex items-center gap-2 rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-300">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Could not submit to the placeholder endpoint. Update <code>apiEndpoint</code> in{' '}
              <code>src/config/site.js</code>.
            </span>
          </div>
        )}
      </form>
    </Card>
  );
}

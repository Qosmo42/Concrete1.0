# AI Developer Context & Coding Guidelines

> **Target Audience**: AI Agents (Claude, Gemini, GPT) and Automated Code Assistants  
> **Repository**: `healthhub-crm` (WaruWenJo Medical Tourism CRM)

---

## 1. Quick Facts for AI Agents

- **Runtime**: Browser (SPA via Vite + React 19).
- **Language**: TypeScript with path alias `@/*` resolving to root `./*`.
- **Styling**: Tailwind CSS classes. When combining classes dynamically, **always** use `cn()` from `@/lib/utils` (wraps `clsx` and `tailwind-merge`).
- **Icons**: Always import icons from `lucide-react`.
- **Notifications**: Always use `toast` from `sonner` via `@/lib/sonner` or directly `import { toast } from 'sonner'`.
- **Database Client**: Singleton client at `import { supabase } from '@/integrations/supabase/client';`.
- **Routing**: **Hash-based**. Use `window.location.hash` (e.g. `window.location.hash = '#/patient-leads'`). Do **not** use react-router browser history.

---

## 2. File Map & Where to Make Changes

| If you need to modify... | Target File / Directory |
|---|---|
| Navigation links or global mock data | `constants.tsx` |
| TypeScript types, interfaces, or enums | `types.ts` |
| Database schema types & client instance | `integrations/supabase/client.ts` |
| Form validation schemas | `lib/validations.ts` |
| Utility helpers (styling, class merging) | `lib/utils.ts` |
| Root layout, route switching, auth gate | `App.tsx` |
| Patient leads / inquiries management | `components/PatientLeads.tsx` |
| Quotation generation & PDF creation | `components/quotations/` |
| Hospital directory & details modal | `components/Hospitals.tsx` |
| Doctor directory & details modal | `components/Doctors.tsx` |
| Unit tests | `tests/unit/*.test.ts` |
| End-to-End browser tests | `tests/e2e/*.spec.ts` |
| Deployment workflow | `.github/workflows/deploy.yml` |

---

## 3. Database Table Quick Reference (`integrations/supabase/client.ts`)

When writing Supabase queries, reference these primary tables:

1. `profiles`: User profile data (`id`, `full_name`, `email`, `phone`, `country`, `medical_history`).
2. `user_roles`: Role permissions (`user_id`, `role: 'admin' | 'user'`).
3. `hospitals`: Healthcare facilities (`id`, `name`, `city`, `address`, `accreditation`, `rating`, `bed_count`, `type`, `country`, `is_active`).
4. `doctors`: Medical specialists (`id`, `name`, `specialty`, `hospital_id`, `languages`, `experience_years`, `consultation_fee`, `is_active`).
5. `appointments`: Booking entries (`id`, `user_id`, `full_name`, `email`, `phone`, `treatment_type`, `preferred_date`, `status`).
6. `patient_journey`: Multi-stage patient care tracking (`id`, `user_id`, `assigned_doctor`, `current_stage`, `visa_complete`, `travel_complete`, `treatment_complete`, `payment_complete`, `postop_complete`, `return_complete`).
7. `patient_enquiries`: Unprocessed leads (`id`, `full_name`, `email`, `phone`, `treatment_interest`, `urgency`, `status`, `assigned_to`).
8. `crm_tasks`: Administrative action items (`id`, `title`, `description`, `assigned_to`, `priority`, `status`, `due_date`).
9. `finance_records`: Transaction ledger (`id`, `patient_id`, `entity_name`, `type`, `amount`, `status`, `category`).
10. `travel_bookings`: Flights & hotel bookings (`id`, `patient_id`, `patient_name`, `type`, `provider`, `reference`, `status`).

---

## 4. Coding Conventions & Best Practices

### A. TypeScript Discipline
- Avoid using `any` wherever possible. Refer to `types.ts` for domain entities (`Patient`, `Lead`, `Hospital`, `Doctor`, `Task`).
- Use enums from `types.ts` instead of raw string literals:
  - Use `LeadStatus.NEW` instead of `'new'`.
  - Use `PatientStatus.CONSULTATION` instead of `'Consultation'`.
  - Use `FacilityType.HOSPITAL` instead of `'Hospital'`.

### B. Form Validation
- Validate incoming user input using schemas defined in `@/lib/validations`:
  ```typescript
  import { appointmentSchema } from '@/lib/validations';
  
  const result = appointmentSchema.safeParse(formData);
  if (!result.success) {
    result.error?.errors.forEach(err => toast.error(err.message));
    return;
  }
  ```

### C. Supabase Query Pattern
- Always handle errors gracefully and provide user feedback:
  ```typescript
  const { data, error } = await supabase
    .from('hospitals')
    .select('*')
    .eq('is_active', true)
    .order('name');

  if (error) {
    console.error('Error fetching hospitals:', error.message);
    toast.error('Failed to load hospitals.');
    return;
  }
  ```

### D. CSS & Styling
- Avoid inline `style={{ ... }}` objects for layout styling. Use Tailwind utility classes.
- Use responsive prefixes: `sm:`, `md:`, `lg:`, `xl:`.

---

## 5. Testing Rules for New Features

Whenever adding or changing application logic:
1. **Unit Tests (`tests/unit/`)**:
   - If adding a utility function in `lib/`, add a corresponding unit test in `tests/unit/utils.test.ts`.
   - If adding or updating a form schema in `lib/validations.ts`, add test cases in `tests/unit/validations.test.ts`.
   - Run `npm run test` to verify before completing changes.
2. **E2E Tests (`tests/e2e/`)**:
   - If introducing a new major user flow, add a Playwright test under `tests/e2e/`.
   - Use `tests/helpers/auth.ts` (`adminLogin(page)`) to bypass the login screen in authenticated tests.

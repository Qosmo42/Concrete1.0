-- Create profiles table for patient data
create table public.profiles (
  id uuid references auth.users on delete cascade primary key,
  full_name text not null,
  email text not null,
  phone text,
  country text,
  medical_history text,
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now()
);

-- Enable RLS
alter table public.profiles enable row level security;

-- Profiles policies
create policy "Users can view their own profile"
  on public.profiles for select
  using (auth.uid() = id);

create policy "Users can insert their own profile"
  on public.profiles for insert
  with check (auth.uid() = id);

create policy "Users can update their own profile"
  on public.profiles for update
  using (auth.uid() = id);

-- Create appointments table
create table public.appointments (
  id uuid not null default gen_random_uuid() primary key,
  user_id uuid references auth.users on delete cascade not null,
  full_name text not null,
  email text not null,
  phone text not null,
  country text not null,
  treatment_type text not null,
  preferred_date date not null,
  message text,
  status text not null default 'pending',
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now()
);

-- Enable RLS
alter table public.appointments enable row level security;

-- Appointments policies
create policy "Users can view their own appointments"
  on public.appointments for select
  using (auth.uid() = user_id);

create policy "Users can insert their own appointments"
  on public.appointments for insert
  with check (auth.uid() = user_id);

create policy "Users can update their own appointments"
  on public.appointments for update
  using (auth.uid() = user_id);

-- Create treatment_costs table
create table public.treatment_costs (
  id uuid not null default gen_random_uuid() primary key,
  treatment_name text not null unique,
  base_cost numeric not null,
  description text,
  duration_days integer,
  created_at timestamp with time zone not null default now()
);

-- Enable RLS
alter table public.treatment_costs enable row level security;

-- Treatment costs policies (public read)
create policy "Anyone can view treatment costs"
  on public.treatment_costs for select
  using (true);

-- Insert sample treatment cost data
insert into public.treatment_costs (treatment_name, base_cost, description, duration_days) values
  ('Cardiac Surgery', 8000, 'Advanced cardiac procedures including bypass surgery', 14),
  ('Orthopedic Surgery', 6000, 'Joint replacement and orthopedic procedures', 10),
  ('Dental Implants', 1200, 'Full dental implant procedures', 7),
  ('IVF Treatment', 3500, 'In-vitro fertilization treatment', 30),
  ('Cosmetic Surgery', 4500, 'Various cosmetic surgery procedures', 7),
  ('Eye Surgery', 2500, 'LASIK and other eye procedures', 3),
  ('Cancer Treatment', 12000, 'Comprehensive cancer treatment programs', 90),
  ('Organ Transplant', 25000, 'Kidney, liver, and other organ transplants', 60);

-- Create function to update timestamps
create or replace function public.update_updated_at_column()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Create triggers for automatic timestamp updates
create trigger update_profiles_updated_at
  before update on public.profiles
  for each row
  execute function public.update_updated_at_column();

create trigger update_appointments_updated_at
  before update on public.appointments
  for each row
  execute function public.update_updated_at_column();
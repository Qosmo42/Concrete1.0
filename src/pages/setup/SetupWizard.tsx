import React, { useState } from 'react';
import { Card, Button, Input, Select, Progress } from '../../components/ui';
import { useAuth } from '../../hooks/useAuth';
import { cn } from '../../lib/utils';
import {
  Building2, Calendar, GraduationCap, BookOpen, Users,
  CheckCircle2, ChevronRight, ChevronLeft, Settings, Shield
} from 'lucide-react';

const SETUP_STEPS = [
  { id: 'school', label: 'School Profile', icon: <Building2 size={18} /> },
  { id: 'academic', label: 'Academic Year', icon: <Calendar size={18} /> },
  { id: 'grades', label: 'Grades & Sections', icon: <GraduationCap size={18} /> },
  { id: 'subjects', label: 'Subjects', icon: <BookOpen size={18} /> },
  { id: 'staff', label: 'Staff & Roles', icon: <Users size={18} /> },
  { id: 'complete', label: 'Complete', icon: <CheckCircle2 size={18} /> },
];

export function SetupWizard({ onComplete }: { onComplete: () => void }) {
  const [currentStep, setCurrentStep] = useState(0);
  const { user } = useAuth();

  const progress = ((currentStep + 1) / SETUP_STEPS.length) * 100;

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-surface-dark flex items-center justify-center p-4">
      <div className="w-full max-w-2xl">
        {/* Header */}
        <div className="text-center mb-8">
          <div className="w-16 h-16 rounded-2xl bg-navy-700 flex items-center justify-center mx-auto mb-4">
            <Building2 size={32} className="text-white" />
          </div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Welcome to ALI School</h1>
          <p className="text-gray-500 dark:text-gray-400 mt-1">Let's set up your school management system</p>
        </div>

        {/* Progress */}
        <div className="mb-8">
          <div className="flex items-center justify-between mb-2">
            {SETUP_STEPS.map((step, i) => (
              <div key={step.id} className="flex items-center">
                <div className={cn(
                  'w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-all',
                  i < currentStep ? 'bg-emerald-500 text-white' :
                  i === currentStep ? 'bg-navy-600 text-white' :
                  'bg-gray-200 dark:bg-gray-700 text-gray-500'
                )}>
                  {i < currentStep ? <CheckCircle2 size={14} /> : i + 1}
                </div>
                {i < SETUP_STEPS.length - 1 && (
                  <div className={cn(
                    'w-8 sm:w-16 h-0.5 mx-1',
                    i < currentStep ? 'bg-emerald-500' : 'bg-gray-200 dark:bg-gray-700'
                  )} />
                )}
              </div>
            ))}
          </div>
          <p className="text-sm text-center text-gray-500 dark:text-gray-400 mt-2">
            Step {currentStep + 1} of {SETUP_STEPS.length}: {SETUP_STEPS[currentStep].label}
          </p>
        </div>

        {/* Step Content */}
        <Card>
          {currentStep === 0 && <SchoolProfileStep />}
          {currentStep === 1 && <AcademicYearStep />}
          {currentStep === 2 && <GradesSectionsStep />}
          {currentStep === 3 && <SubjectsStep />}
          {currentStep === 4 && <StaffRolesStep />}
          {currentStep === 5 && <CompleteStep onComplete={onComplete} />}

          {/* Navigation */}
          {currentStep < 5 && (
            <div className="flex items-center justify-between mt-6 pt-4 border-t border-gray-100 dark:border-gray-800">
              <Button
                variant="ghost"
                onClick={() => setCurrentStep((s) => Math.max(0, s - 1))}
                disabled={currentStep === 0}
              >
                <ChevronLeft size={16} /> Back
              </Button>
              <Button onClick={() => setCurrentStep((s) => Math.min(5, s + 1))}>
                {currentStep === 4 ? 'Complete Setup' : 'Next'} <ChevronRight size={16} />
              </Button>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

function SchoolProfileStep() {
  return (
    <div className="space-y-4">
      <h3 className="text-lg font-semibold text-gray-900 dark:text-white">School Profile</h3>
      <p className="text-sm text-gray-500">Enter your school's basic information.</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Input label="School Name" placeholder="e.g., ALI School" required />
        <Input label="Email" type="email" placeholder="info@school.et" required />
        <Input label="Phone" placeholder="+251..." />
        <Input label="Address" placeholder="City, Region" />
        <Input label="Established Year" type="number" placeholder="2010" />
        <Input label="Motto" placeholder="Excellence in Education" />
      </div>
    </div>
  );
}

function AcademicYearStep() {
  return (
    <div className="space-y-4">
      <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Academic Year</h3>
      <p className="text-sm text-gray-500">Configure your current academic year.</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Input label="Academic Year Name" placeholder="e.g., 2025/26" required />
        <Input label="Start Date" type="date" required />
        <Input label="End Date" type="date" required />
        <Select label="Number of Terms" options={[
          { value: '2', label: '2 Terms (Semesters)' },
          { value: '3', label: '3 Terms' },
        ]} />
      </div>
    </div>
  );
}

function GradesSectionsStep() {
  return (
    <div className="space-y-4">
      <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Grades & Sections</h3>
      <p className="text-sm text-gray-500">Set up your grade structure and sections.</p>
      <div className="space-y-3">
        {[
          { grade: 'Grade 9', sections: 2 },
          { grade: 'Grade 10', sections: 3 },
          { grade: 'Grade 11', sections: 2 },
          { grade: 'Grade 12', sections: 2 },
        ].map((item) => (
          <div key={item.grade} className="flex items-center gap-4 p-3 rounded-lg border border-gray-100 dark:border-gray-800">
            <span className="text-sm font-medium text-gray-900 dark:text-gray-100 w-24">{item.grade}</span>
            <Input
              label=""
              type="number"
              defaultValue={item.sections}
              className="w-24"
              placeholder="Sections"
            />
            <span className="text-xs text-gray-500">sections</span>
            <Input
              label=""
              type="number"
              defaultValue={40}
              className="w-24"
              placeholder="Capacity"
            />
            <span className="text-xs text-gray-500">capacity each</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function SubjectsStep() {
  return (
    <div className="space-y-4">
      <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Subjects</h3>
      <p className="text-sm text-gray-500">Configure subjects offered at your school.</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {[
          'Mathematics', 'Physics', 'Chemistry', 'Biology',
          'English', 'Amharic', 'History', 'Geography',
          'Civics', 'ICT',
        ].map((subject) => (
          <label key={subject} className="flex items-center gap-3 p-3 rounded-lg border border-gray-100 dark:border-gray-800 cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-800/50">
            <input type="checkbox" defaultChecked className="w-4 h-4 rounded border-gray-300 text-navy-600 focus:ring-navy-500" />
            <span className="text-sm text-gray-700 dark:text-gray-300">{subject}</span>
          </label>
        ))}
      </div>
      <Button variant="outline" size="sm"><span className="text-navy-600">+ Add Custom Subject</span></Button>
    </div>
  );
}

function StaffRolesStep() {
  return (
    <div className="space-y-4">
      <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Staff & Roles</h3>
      <p className="text-sm text-gray-500">Add initial staff members and assign roles.</p>
      <div className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Input label="Full Name" placeholder="Staff name" />
          <Input label="Email" type="email" placeholder="email@school.et" />
          <Select label="Role" options={[
            { value: 'school_admin', label: 'School Admin' },
            { value: 'teacher', label: 'Teacher' },
            { value: 'registrar', label: 'Registrar' },
            { value: 'accountant', label: 'Accountant' },
            { value: 'librarian', label: 'Librarian' },
          ]} />
        </div>
        <Button variant="outline" size="sm">+ Add Another Staff Member</Button>
      </div>
      <div className="p-3 rounded-lg bg-blue-50 dark:bg-blue-900/20 border border-blue-100 dark:border-blue-800">
        <p className="text-xs text-blue-700 dark:text-blue-300">
          You can add more staff members later from the Users & Roles section.
        </p>
      </div>
    </div>
  );
}

function CompleteStep({ onComplete }: { onComplete: () => void }) {
  return (
    <div className="text-center py-8">
      <div className="w-20 h-20 rounded-full bg-emerald-100 dark:bg-emerald-900/30 flex items-center justify-center mx-auto mb-4">
        <CheckCircle2 size={40} className="text-emerald-600 dark:text-emerald-400" />
      </div>
      <h3 className="text-xl font-bold text-gray-900 dark:text-white mb-2">Setup Complete!</h3>
      <p className="text-gray-500 dark:text-gray-400 max-w-md mx-auto mb-6">
        Your school management system is ready. You can now start adding students, recording attendance, and managing academics.
      </p>
      <div className="flex flex-col sm:flex-row gap-3 justify-center">
        <Button onClick={onComplete} size="lg">
          Go to Dashboard <ChevronRight size={16} />
        </Button>
        <Button variant="outline" size="lg" onClick={onComplete}>
          Add Students
        </Button>
      </div>
    </div>
  );
}
